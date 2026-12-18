// Hosts the rain engine inside the browser: owns the animation loop, canvas sizing, quality
// governor, reduced-motion / visibility / offscreen pausing, streaming text coalescing and
// palette CSS variable sync. Only one rAF loop exists per mounted view.
import type { MatrixConfig } from '../../shared/config.ts'
import { RAIN_STREAMS, type MatrixMode, type RainStream } from '../../shared/types.ts'
import { MOTION, RAIN_BASE } from '../../shared/motion.ts'
import { palettesFromColors, mixPalette, writePaletteToStyle } from '../../shared/palette.ts'
import { tuneLaserGrid } from './LaserGrid.ts'
import { RainEngine } from './RainEngine.ts'
import { QualityGovernor, TIER_PROFILES, type QualityTier } from './quality.ts'
import { VisualStateController, type VisualSnapshot } from './VisualStateController.ts'

export interface RainDriverOptions {
  readonly canvas: HTMLCanvasElement
  readonly config: MatrixConfig
  readonly initialMode?: MatrixMode
  /** Called when the auto quality governor (or a config change) moves the active tier. */
  readonly onTierChange?: (tier: QualityTier) => void
}

type ReducedMotionQuery = MediaQueryList

/** Upper bound for streamed text waiting to be fed into the engine (characters). */
const MAX_PENDING_TEXT = 120000

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now()
}

export class RainDriver {
  private readonly canvas: HTMLCanvasElement
  private readonly engine: RainEngine
  private readonly controller: VisualStateController
  private governor: QualityGovernor
  private config: MatrixConfig
  private readonly onTierChange: ((tier: QualityTier) => void) | undefined
  private readonly onTier = (tier: QualityTier): void => {
    if (this.onTierChange !== undefined) this.onTierChange(tier)
  }

  private root: HTMLElement | null = null
  private rafId = 0
  private running = false
  private disposed = false
  private lastTickAt = 0
  private lastDrawAt = 0
  private lastRevisionSeen = 0
  private lastEnteredErrorAt: number | null = null
  private lastWrittenPaletteKey = ''
  private pending: Record<RainStream, string> = { text: '', reasoning: '', tool: '' }
  private drainCursor = 0
  private cssW = 0
  private cssH = 0
  private reduced = false
  private hidden = false
  private offscreen = false
  private listeners: Array<() => void> = []
  private resizeObserver: ResizeObserver | null = null
  private intersectionObserver: IntersectionObserver | null = null
  private mediaQuery: ReducedMotionQuery | null = null

  constructor(options: RainDriverOptions) {
    this.canvas = options.canvas
    this.config = options.config
    this.onTierChange = options.onTierChange
    this.engine = new RainEngine(options.canvas)
    this.controller = new VisualStateController(options.initialMode ?? 'idle', palettesFromColors(options.config.appearance.colors))
    this.governor = new QualityGovernor(options.config.quality)
    this.reduced = this.computeReduced()
    this.engine.setReduced(this.reduced)
    this.configureEngine()
    // A restored session paints its settled state immediately; no historical replay.
    this.lastRevisionSeen = 0
  }

  // ── public controls ─────────────────────────────────────────────────────────

  get tier(): QualityTier {
    return this.governor.current
  }

  get isReduced(): boolean {
    return this.reduced
  }

  /** Root element that carries the `--tm-*` palette custom properties (the stage root). */
  attachRoot(root: HTMLElement | null): void {
    this.root = root
    this.lastWrittenPaletteKey = ''
    this.syncStaticNow()
  }

  setConfig(config: MatrixConfig): void {
    const previous = this.config
    this.config = config
    const before = this.governor.current
    // Rebuild the governor only when the quality setting itself changed: appearance edits
    // (colour, glyph size, grid tuning, …) must not discard a measured downgrade or reset it.
    if (config.quality !== previous.quality) {
      this.governor = new QualityGovernor(config.quality)
      if (config.quality === 'auto') this.governor.setQuality('auto')
    }
    const tierAfter = this.governor.current
    this.configureEngine()
    if (tierAfter !== before) {
      this.resizeCanvas()
      this.onTier(tierAfter)
    }
    const reducedNow = this.computeReduced()
    const reducedChanged = reducedNow !== this.reduced
    if (reducedChanged) {
      this.reduced = reducedNow
      this.engine.setReduced(reducedNow)
      if (reducedNow) this.flushPendingIntoEngine()
    }
    // Colour edits retarget the controller (it fades from the currently displayed palette).
    const palettesChanged = this.controller.setPalettes(palettesFromColors(config.appearance.colors), nowMs())
    if (this.reduced && (reducedChanged || palettesChanged)) {
      // Reduced motion has no rAF loop: repaint the fixed frame and CSS variables right away.
      this.paintStatic()
    } else {
      this.syncStaticNow()
    }
    this.refreshRunState()
  }

  setMode(mode: MatrixMode): void {
    if (this.disposed) return
    const now = nowMs()
    const changed = this.controller.setTarget(mode, now)
    if (!changed) return
    if (this.reduced) this.paintStatic()
  }

  /** Feed freshly arrived model-authored text into one rain stream. */
  emitText(text: string, stream: RainStream = 'text'): void {
    if (this.disposed || text.length === 0) return
    if (this.reduced) {
      // Reduced motion has no rAF loop to drain the queue: paint the text straight into the
      // deterministic still frame instead.
      this.engine.emitText(text, stream)
      this.engine.renderStill()
      return
    }
    let pending = this.pending[stream] + text
    if (pending.length > MAX_PENDING_TEXT) pending = pending.slice(-MAX_PENDING_TEXT)
    this.pending[stream] = pending
    if (!this.running) this.drainText(nowMs())
  }

  /**
   * Feed model-authored text that already existed (mount, session switch, history load).
   * It goes straight into the rain buffer without pacing or line pulses, so the rain spells
   * the session's output immediately; an empty string seeds nothing.
   */
  seedText(text: string, stream: RainStream = 'text'): void {
    if (this.disposed || text.length === 0) return
    this.engine.emitText(text, stream)
    if (this.reduced) this.engine.renderStill()
  }

  /**
   * Per-stream characters already fed that have not finished falling (queued, in drops or in pulses).
   * A remount can seed exactly this remainder instead of replaying the whole history.
   */
  remainingStreams(): Record<RainStream, string> {
    return this.engine.remainingStreams()
  }

  /** Remaining characters of one stream (defaults to the visible answer stream). */
  remainingText(stream: RainStream = 'text'): string {
    return this.engine.remainingText(stream)
  }

  /** Move any queued streaming text into the engine when the loop stops (reduced motion). */
  private flushPendingIntoEngine(): void {
    for (const stream of RAIN_STREAMS) {
      const pending = this.pending[stream]
      if (pending.length === 0) continue
      this.engine.emitText(pending, stream)
      this.pending[stream] = ''
    }
  }

  /** Start observing the canvas and, when motion is allowed, start the single rAF loop. */
  start(): void {
    if (this.disposed) return
    this.observe()
    this.resizeCanvas()
    this.refreshRunState()
  }

  stop(): void {
    this.cancelLoop()
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.cancelLoop()
    for (const off of this.listeners) off()
    this.listeners = []
    if (this.resizeObserver !== null) this.resizeObserver.disconnect()
    if (this.intersectionObserver !== null) this.intersectionObserver.disconnect()
    this.resizeObserver = null
    this.intersectionObserver = null
    this.engine.dispose()
    this.pending = { text: '', reasoning: '', tool: '' }
    this.drainCursor = 0
  }

  // ── environment observation ─────────────────────────────────────────────────

  private computeReduced(): boolean {
    const setting = this.config.motion.reducedMotion
    if (setting === 'on') return true
    if (setting === 'off') return false
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  }

  private observe(): void {
    if (typeof window === 'undefined') return
    try {
      const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
      this.mediaQuery = mq
      const onReduced = (): void => this.handleReducedChange()
      if (typeof mq.addEventListener === 'function') {
        mq.addEventListener('change', onReduced)
        this.listeners.push(() => mq.removeEventListener('change', onReduced))
      }
    } catch {
      this.mediaQuery = null
    }
    if (typeof document !== 'undefined') {
      this.hidden = document.visibilityState === 'hidden'
      const onVisibility = (): void => {
        this.hidden = document.visibilityState === 'hidden'
        this.refreshRunState()
      }
      document.addEventListener('visibilitychange', onVisibility)
      this.listeners.push(() => document.removeEventListener('visibilitychange', onVisibility))
    }
    const onResize = (): void => this.resizeCanvas()
    window.addEventListener('resize', onResize)
    this.listeners.push(() => window.removeEventListener('resize', onResize))
    if (typeof ResizeObserver !== 'undefined') {
      try {
        const ro = new ResizeObserver(onResize)
        ro.observe(this.canvas)
        this.resizeObserver = ro
      } catch {
        this.resizeObserver = null
      }
    }
    if (typeof IntersectionObserver !== 'undefined') {
      try {
        const io = new IntersectionObserver(entries => {
          const entry = entries[entries.length - 1]
          if (entry !== undefined) {
            this.offscreen = !(entry.isIntersecting || entry.intersectionRatio > 0)
            this.refreshRunState()
          }
        })
        io.observe(this.canvas)
        this.intersectionObserver = io
      } catch {
        this.intersectionObserver = null
      }
    }
    const fonts = (document as Document & { fonts?: FontFaceSet }).fonts
    if (fonts !== undefined && typeof fonts.ready?.then === 'function') {
      const onFonts = (): void => {
        this.engine.invalidateFonts()
        if (this.reduced) this.engine.renderStill()
      }
      fonts.ready.then(onFonts).catch(() => undefined)
      if (typeof fonts.addEventListener === 'function') {
        fonts.addEventListener('loadingdone', onFonts)
        this.listeners.push(() => fonts.removeEventListener('loadingdone', onFonts))
      }
    }
  }

  private handleReducedChange(): void {
    const next = this.computeReduced()
    if (next === this.reduced) return
    this.reduced = next
    this.engine.setReduced(next)
    if (next) {
      this.flushPendingIntoEngine()
      this.paintStatic()
    }
    this.refreshRunState()
  }

  private shouldAnimate(): boolean {
    if (this.disposed || this.reduced) return false
    if (this.config.motion.pauseWhenHidden && (this.hidden || this.offscreen)) return false
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return false
    return true
  }

  private refreshRunState(): void {
    if (this.shouldAnimate()) {
      if (!this.running) this.startLoop()
    } else {
      this.cancelLoop()
      if (this.reduced) {
        this.flushPendingIntoEngine()
        this.paintStatic()
      }
    }
  }

  // ── sizing ──────────────────────────────────────────────────────────────────

  private resizeCanvas(): void {
    if (this.disposed) return
    let width = 0
    let height = 0
    try {
      const rect = this.canvas.getBoundingClientRect()
      width = rect.width
      height = rect.height
    } catch {
      width = 0
      height = 0
    }
    if (!(width > 0) || !(height > 0)) {
      width = typeof window !== 'undefined' ? window.innerWidth : 0
      height = typeof window !== 'undefined' ? window.innerHeight : 0
    }
    if (!(width > 0) || !(height > 0)) return
    if (Math.abs(width - this.cssW) < 0.5 && Math.abs(height - this.cssH) < 0.5) return
    this.cssW = width
    this.cssH = height
    this.engine.resize(width, height)
    if (this.reduced) this.paintStatic()
  }

  // ── engine configuration ────────────────────────────────────────────────────

  private configureEngine(): void {
    const tier = this.governor.current
    const profile = TIER_PROFILES[tier]
    const glowSetting = this.config.appearance.glow
    const glowOn = !this.reduced && tier !== 'low' && (glowSetting === 'auto' ? profile.glow : glowSetting === 'on')
    this.engine.configure({
      densityScale: this.config.appearance.densityScale,
      speedScale: this.config.appearance.speedScale,
      glyphScale: this.config.appearance.glyphScale,
      tier,
      glowOn,
      laser: tuneLaserGrid(this.config.appearance.grid),
    })
  }

  // ── loop ────────────────────────────────────────────────────────────────────

  private startLoop(): void {
    this.running = true
    this.lastTickAt = 0
    this.lastDrawAt = 0
    this.rafId = requestAnimationFrame(this.tick)
  }

  private cancelLoop(): void {
    this.running = false
    if (this.rafId !== 0) {
      cancelAnimationFrame(this.rafId)
      this.rafId = 0
    }
  }

  private effectiveCap(): number {
    const cfgCap = this.config.motion.fpsCap
    const tierCap = TIER_PROFILES[this.governor.current].fpsCap
    return tierCap === null ? cfgCap : Math.min(cfgCap, tierCap)
  }

  private drainText(now: number): void {
    const active: RainStream[] = []
    for (const stream of RAIN_STREAMS) {
      if (this.pending[stream].length > 0) active.push(stream)
    }
    if (active.length === 0) return
    // Split the per-frame budget fairly across streams that currently have queued text.
    const share = Math.ceil(RAIN_BASE.maxCharsPerFrame / active.length)
    let emitted = false
    for (let i = 0; i < active.length; i += 1) {
      const stream = active[(this.drainCursor + i) % active.length]
      if (stream === undefined) continue
      const pending = this.pending[stream]
      const take = Math.min(share, pending.length)
      if (take <= 0) continue
      const chunk = pending.slice(0, take)
      this.pending[stream] = pending.slice(take)
      this.engine.emitText(chunk, stream)
      emitted = true
    }
    this.drainCursor = (this.drainCursor + 1) % active.length
    if (emitted) this.engine.pulse(now)
  }

  private readonly tick = (now: number): void => {
    if (!this.running || this.disposed) return
    this.rafId = requestAnimationFrame(this.tick)
    const rawDt = this.lastTickAt === 0 ? 0 : now - this.lastTickAt
    this.lastTickAt = now
    const cap = this.effectiveCap()
    const minInterval = 1000 / cap - 0.5
    if (this.lastDrawAt !== 0 && now - this.lastDrawAt < minInterval) return
    // Frame-time governor: only meaningful when the cap itself is not pacing the loop.
    if (rawDt > 0 && this.config.quality === 'auto' && this.config.motion.fpsCap >= 60) {
      const downgraded = this.governor.observe(rawDt, now)
      if (downgraded !== null) {
        this.configureEngine()
        this.resizeCanvas()
        this.onTier(downgraded)
      }
    }
    const dtSec = this.lastDrawAt === 0 ? 0 : Math.min(0.1, (now - this.lastDrawAt) / 1000)
    this.lastDrawAt = now

    this.drainText(now)
    const snap = this.controller.snapshot(now)
    // Error entry: replay the 120 ms tear exactly once per entry.
    if (snap.target === 'error' && snap.enteredErrorAt !== null && snap.enteredErrorAt !== this.lastEnteredErrorAt) {
      this.lastEnteredErrorAt = snap.enteredErrorAt
      this.engine.triggerTear(now, MOTION.errorTearInMs)
    } else if (snap.target !== 'error') {
      this.lastEnteredErrorAt = null
    }
    this.engine.setParams(snap.rain)
    this.engine.setAppearance(snap.theme.from, snap.theme.to, snap.theme.blend)
    this.syncRootTheme(snap, false)
    this.engine.step(dtSec, now)
  }

  // ── CSS palette sync ────────────────────────────────────────────────────────

  private syncRootTheme(snap: VisualSnapshot, staticOnly: boolean): void {
    const root = this.root
    if (root === null) return
    try {
      if (staticOnly || !snap.themeActive) {
        // Settled (or static) frames use the target palette the controller currently holds,
        // which reflects the user's configured stage colours.
        const palette = snap.theme.to
        const key = `settled:${snap.target}:${snap.revision}`
        if (key !== this.lastWrittenPaletteKey) {
          writePaletteToStyle(root.style, palette)
          this.lastWrittenPaletteKey = key
        }
      } else {
        const mixed = mixPalette(snap.theme.from, snap.theme.to, snap.theme.blend)
        writePaletteToStyle(root.style, mixed)
        this.lastWrittenPaletteKey = ''
      }
    } catch {
      // A detached root is harmless: the next attach re-syncs.
    }
  }

  private syncStaticNow(): void {
    if (this.root === null) return
    const now = nowMs()
    const snap = this.controller.snapshot(now)
    if (this.reduced) {
      this.engine.setAppearance(snap.theme.from, snap.theme.to, snap.theme.blend)
      this.syncRootTheme({ ...snap, themeActive: false }, true)
    } else {
      this.syncRootTheme(snap, false)
    }
  }

  /** Paint the deterministic still frame (reduced motion / paused): palette, canvas and CSS vars together. */
  private paintStatic(): void {
    this.controller.finish()
    const now = nowMs()
    const snap = this.controller.snapshot(now)
    this.engine.setAppearance(snap.theme.from, snap.theme.to, snap.theme.blend)
    this.engine.renderStill()
    this.syncRootTheme({ ...snap, themeActive: false }, true)
  }
}
