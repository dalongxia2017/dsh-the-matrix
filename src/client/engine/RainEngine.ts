// Canvas2D rain simulation and renderer.
//
// The engine owns only the rain canvas: drops, their glyphs, trail fade, bottom dissipation,
// data-driven content drops, line pulses, error jitter/tear, palette crossfade and the ambient
// neon lattice backdrop. It never touches React or the DOM outside its own canvas; the driver
// calls `step()` once per animation frame
// and `renderStill()` when motion is reduced or paused.
//
// Rain glyphs come exclusively from three model-authored streams — visible answer text,
// reasoning text, and tool-call invocation text (name + raw arguments) — each with its own
// TextRainBuffer and tint. There is no decorative glyph set, and characters are handed out
// exactly once. A taken chunk travels down with its drop (or pulse) and disappears at the
// bottom; it never returns to the queue. When the last drop has left the screen, drawing
// stops and the canvas stays blank until new model text arrives.
import { streamTint, type Palette } from '../../shared/palette.ts'
import { MODE_RAIN, MOTION, RAIN_BASE, type RainParams } from '../../shared/motion.ts'
import { RAIN_STREAMS, type RainStream } from '../../shared/types.ts'
import { drawLaserGrid, LASER_GRID, type LaserGridParams } from './LaserGrid.ts'
import {
  buildContentSheet, CONTENT_CHUNK_GLYPHS, variantRow, type AtlasOptions, type SpriteSheet,
} from './GlyphAtlas.ts'
import { TextRainBuffer } from './TextRainBuffer.ts'
import { TIER_PROFILES, type QualityTier, type TierProfile } from './quality.ts'

const MAX_PULSES = 6
const PULSE_RATE_MS = 140
const CONTENT_REBUILD_MS = 400
const BOTTOM_FADE_PX = MOTION.bottomFadePx
const TEAR_BAND_PX = 22
const TEAR_BUCKET_MS = 30
const TEAR_PERIODIC_MIN_MS = MOTION.errorTearIntervalMinMs
const TEAR_PERIODIC_MAX_MS = MOTION.errorTearIntervalMaxMs
const TEAR_PERIODIC_DURATION_MS = MOTION.errorTearMaxMs
const STILL_ALPHA = 0.6

export interface EngineSettings {
  readonly densityScale: number
  readonly speedScale: number
  /** Glyph/cell size multiplier relative to the built-in cell metrics (omitted → 1, the default look). */
  readonly glyphScale?: number
  readonly tier: QualityTier
  /** Final resolved glow decision (config + tier + reduced motion already applied by the driver). */
  readonly glowOn: boolean
  /** Lattice parameters derived from the background tuning (omitted → `LASER_GRID`). */
  readonly laser?: LaserGridParams
}

interface Drop {
  readonly far: boolean
  readonly col: number
  /** Head cell top edge in CSS px; the trail extends upward. */
  y: number
  baseSpeed: number
  trail: number
  seed: number
  content: readonly string[] | null
  stream: RainStream
  retiring: boolean
  jitter: boolean
  jitterHz: number
  jitterPhase: number
}

interface Pulse {
  readonly x: number
  readonly y: number
  readonly speed: number
  readonly trail: number
  readonly seed: number
  ageMs: number
  readonly ttlMs: number
  readonly chars: readonly string[] | null
  readonly stream: RainStream
}

interface AtlasSet {
  /** Text sheets, one per chunk of CONTENT_CHUNK_GLYPHS distinct glyphs. */
  readonly contentChunks: SpriteSheet[]
  contentVersion: number
  builtAt: number
}

interface GlyphSprite {
  readonly sheet: SpriteSheet
  readonly glyph: number
}

interface StillSource {
  readonly stream: RainStream
  readonly usePending: boolean
  readonly chars: readonly string[]
}

function emptyAtlasSet(): AtlasSet {
  return { contentChunks: [], contentVersion: -1, builtAt: -Infinity }
}

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value
}

function randomInt(min: number, max: number): number {
  const lo = Math.ceil(Math.min(min, max))
  const hi = Math.floor(Math.max(min, max))
  return lo + Math.floor(Math.random() * (hi - lo + 1))
}

/** Cheap deterministic hash → [0, 1). Used for tears and static frames. */
function hash01(a: number, b: number, c: number, d = 0): number {
  let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 2246822519) + Math.imul(d | 0, 3266489917)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}

/** Wall clock for one-off still frames, which may run without a rAF timestamp. */
function clockNow(): number {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') return performance.now()
  return Date.now()
}

export class RainEngine {
  private readonly canvas: HTMLCanvasElement
  private readonly ctx: CanvasRenderingContext2D | null
  private width = 0
  private height = 0
  private dpr = 1
  private cellW: number = RAIN_BASE.cellWidth
  private cellH: number = RAIN_BASE.cellHeight
  private fontSize: number = RAIN_BASE.fontSize
  private cols = 1
  private drops: Drop[] = []
  private pulses: Pulse[] = []
  private initialised = false

  /** Three independent glyph queues: answers, reasoning text and tool-call invocation text. */
  private readonly buffers: Record<RainStream, TextRainBuffer> = {
    text: new TextRainBuffer(),
    reasoning: new TextRainBuffer(),
    tool: new TextRainBuffer(),
  }
  private fillCursor = 0
  private pulseCursor = 0

  private fromPalette: Palette | null = null
  private toPalette: Palette | null = null
  private blend = 0
  private params: RainParams = MODE_RAIN.idle

  private densityScale = 1
  private speedScale = 1
  private glyphScale = 1
  private laser: LaserGridParams = LASER_GRID
  private tier: QualityTier = 'high'
  private glowSetting = true
  private atlases = new Map<Palette, Record<RainStream, AtlasSet>>()

  private lastPulseAt = -1e9
  private tearUntil = 0
  private tearDuration = 1
  private tearSeed = 1
  private nextPeriodicTearAt = 0
  private lastNow = 0
  private reduced = false

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d', { alpha: true })
  }

  // ── configuration ───────────────────────────────────────────────────────────

  configure(settings: EngineSettings): void {
    const nextGlow = settings.glowOn
    if (nextGlow !== this.glowSetting) {
      this.glowSetting = nextGlow
      this.atlases.clear()
    }
    const rawGlyphScale = settings.glyphScale
    const nextGlyphScale = rawGlyphScale !== undefined && Number.isFinite(rawGlyphScale) && rawGlyphScale > 0 ? rawGlyphScale : 1
    const glyphChanged = nextGlyphScale !== this.glyphScale
    if (glyphChanged) {
      this.glyphScale = nextGlyphScale
      this.atlases.clear()
    }
    this.tier = settings.tier
    this.densityScale = settings.densityScale
    this.speedScale = settings.speedScale
    this.laser = settings.laser ?? LASER_GRID
    // A new glyph size changes the cell grid: re-run layout against the last known canvas size.
    if (glyphChanged && this.width > 0 && this.height > 0) this.resize(this.width, this.height)
  }

  setParams(params: RainParams): void {
    this.params = params
  }

  setAppearance(from: Palette, to: Palette, blend: number): void {
    this.fromPalette = from
    this.toPalette = to
    this.blend = clamp01(blend)
  }

  /** Called by the driver when the web font set finishes loading: sprite sheets are repainted. */
  invalidateFonts(): void {
    this.atlases.clear()
  }

  // ── layout ──────────────────────────────────────────────────────────────────

  resize(cssWidth: number, cssHeight: number): void {
    const width = Math.max(1, Math.floor(cssWidth))
    const height = Math.max(1, Math.floor(cssHeight))
    const narrow = width < RAIN_BASE.narrowBreakpointPx
    const cellW = (narrow ? RAIN_BASE.narrowCellWidth : RAIN_BASE.cellWidth) * this.glyphScale
    const cellH = (narrow ? RAIN_BASE.narrowCellHeight : RAIN_BASE.cellHeight) * this.glyphScale
    const fontSize = (narrow ? RAIN_BASE.narrowFontSize : RAIN_BASE.fontSize) * this.glyphScale
    const deviceDpr = typeof window !== 'undefined' && typeof window.devicePixelRatio === 'number' && window.devicePixelRatio > 0
      ? window.devicePixelRatio : 1
    const dpr = Math.min(deviceDpr, this.profile().dprCap)
    const metricsChanged = cellW !== this.cellW || cellH !== this.cellH || fontSize !== this.fontSize || dpr !== this.dpr
    this.width = width
    this.height = height
    if (dpr !== this.dpr) this.dpr = dpr
    if (metricsChanged) {
      this.cellW = cellW
      this.cellH = cellH
      this.fontSize = fontSize
      this.atlases.clear()
    }
    const backingW = Math.max(1, Math.round(width * this.dpr))
    const backingH = Math.max(1, Math.round(height * this.dpr))
    if (this.canvas.width !== backingW) this.canvas.width = backingW
    if (this.canvas.height !== backingH) this.canvas.height = backingH
    const cols = Math.max(1, Math.floor(width / cellW))
    if (metricsChanged || cols !== this.cols) {
      this.cols = cols
      this.drops = []
      this.pulses = []
      this.initialised = false
    }
  }

  private profile(): TierProfile {
    return TIER_PROFILES[this.tier]
  }

  // ── data-driven input ───────────────────────────────────────────────────────

  /**
   * Feed model-authored text into one stream. Every drop, pulse and still-frame glyph
   * afterwards is taken from that stream exactly once: taking removes the characters, so
   * each one falls once.
   */
  emitText(text: string, stream: RainStream = 'text'): void {
    this.buffers[stream].push(text)
  }

  private hasPendingText(): boolean {
    for (const stream of RAIN_STREAMS) if (this.buffers[stream].length > 0) return true
    return false
  }

  private nextPendingStream(start: number): RainStream | undefined {
    for (let i = 0; i < RAIN_STREAMS.length; i += 1) {
      const stream = RAIN_STREAMS[(start + i) % RAIN_STREAMS.length]
      if (stream !== undefined && this.buffers[stream].length > 0) return stream
    }
    return undefined
  }

  /** Take one chunk for a drop, rotating across streams that still have queued characters. */
  private takeStreamText(count: number): { readonly stream: RainStream; readonly chars: readonly string[] } | null {
    const stream = this.nextPendingStream(this.fillCursor)
    if (stream === undefined) return null
    const chars = this.buffers[stream].take(count)
    if (chars === null) return null
    this.fillCursor = (RAIN_STREAMS.indexOf(stream) + 1) % RAIN_STREAMS.length
    return { stream, chars }
  }

  private fillDrop(drop: Drop, count: number): boolean {
    const next = this.takeStreamText(count)
    if (next === null) return false
    drop.stream = next.stream
    drop.content = next.chars
    return true
  }

  /**
   * Per-stream characters that were fed but have not fallen off the bottom yet: those riding
   * live drops or pulses plus those still queued. Used to hand unfinished rain over to a new
   * engine when the view is remounted, so nothing already fallen is rained a second time.
   */
  remainingStreams(): Record<RainStream, string> {
    const remaining: Record<RainStream, string> = { text: '', reasoning: '', tool: '' }
    for (const stream of RAIN_STREAMS) {
      const parts: string[] = []
      for (const drop of this.drops) {
        if (drop.stream === stream && drop.content !== null) for (const ch of drop.content) parts.push(ch)
      }
      for (const pulse of this.pulses) {
        if (pulse.stream === stream && pulse.chars !== null) for (const ch of pulse.chars) parts.push(ch)
      }
      for (const ch of this.buffers[stream].pending()) parts.push(ch)
      remaining[stream] = parts.join('')
    }
    return remaining
  }

  /** Remaining characters of one stream (defaults to the visible answer stream). */
  remainingText(stream: RainStream = 'text'): string {
    return this.remainingStreams()[stream]
  }

  /**
   * Spawn a short-lived "line pulse": 6–12 glyphs travelling 60–140 px while fading over
   * 420–650 ms. Rate-limited so bursts of text never become a strobe.
   */
  pulse(nowMs: number): void {
    if (this.reduced) return
    if (nowMs - this.lastPulseAt < PULSE_RATE_MS) return
    const stream = this.nextPendingStream(this.pulseCursor)
    if (stream === undefined) return
    this.lastPulseAt = nowMs
    if (this.pulses.length >= MAX_PULSES) this.pulses.shift()
    const col = randomInt(0, this.cols - 1)
    const trail = randomInt(6, 12)
    const distance = MOTION.trailDropMinPx + Math.random() * (MOTION.trailDropMaxPx - MOTION.trailDropMinPx)
    const ttl = MOTION.trailFadeMinMs + Math.random() * (MOTION.trailFadeMaxMs - MOTION.trailFadeMinMs)
    const chars = this.buffers[stream].take(trail)
    if (chars === null) return
    this.pulseCursor = (RAIN_STREAMS.indexOf(stream) + 1) % RAIN_STREAMS.length
    const x = col * this.cellW
    const y = Math.random() * Math.max(1, this.height - distance - trail * this.cellH) + trail * this.cellH
    this.pulses.push({
      x, y, speed: distance / (ttl / 1000), trail,
      seed: randomInt(1, 2147483000), ageMs: 0, ttlMs: ttl, chars, stream,
    })
  }

  /** Horizontal tearing shift: 120 ms on error entry, then at most 100 ms every 8–12 s. */
  triggerTear(nowMs: number, durationMs: number): void {
    const profile = this.profile()
    if (this.reduced || !profile.tear) return
    this.tearUntil = Math.max(this.tearUntil, nowMs + durationMs)
    this.tearDuration = Math.max(1, durationMs)
    this.tearSeed = (Math.imul(this.tearSeed, 1664525) + 1013904223) | 0
  }

  setReduced(reduced: boolean): void {
    this.reduced = reduced
  }

  // ── population ──────────────────────────────────────────────────────────────

  private resetDrop(drop: Drop, initial: boolean): void {
    const p = this.params
    const trailMin = Math.max(4, Math.round(p.trailMin))
    const trailMax = Math.max(trailMin, Math.round(p.trailMax))
    const trail = randomInt(trailMin, trailMax)
    const minSpeed = drop.far ? RAIN_BASE.farSpeedMin * (p.farSpeedMul / 0.5) * 0.5 : RAIN_BASE.speedMin
    const maxSpeed = drop.far ? RAIN_BASE.farSpeedMax * (p.farSpeedMul / 0.5) * 0.5 : RAIN_BASE.speedMax
    const spread = 1 + (Math.random() * 2 - 1) * RAIN_BASE.speedJitter
    drop.trail = trail
    drop.baseSpeed = (minSpeed + Math.random() * (maxSpeed - minSpeed)) * spread
    drop.seed = randomInt(1, 2147483000)
    drop.retiring = false
    drop.jitter = !drop.far && p.jitterFraction > 0 && Math.random() < p.jitterFraction
    drop.jitterHz = RAIN_BASE.errorJitterHzMin + Math.random() * (RAIN_BASE.errorJitterHzMax - RAIN_BASE.errorJitterHzMin)
    drop.jitterPhase = Math.random() * Math.PI * 2
    // Both the main and the far layer spell out the model's own text (null while there is none).
    drop.content = null
    drop.stream = 'text'
    this.fillDrop(drop, trail)
    if (initial) {
      drop.y = Math.random() * (this.height + trail * this.cellH * 0.5) - trail * this.cellH * 0.5
    } else {
      drop.y = -trail * this.cellH - Math.random() * this.cellH * 2
    }
  }

  private createDrop(far: boolean, initial: boolean): Drop {
    const drop: Drop = {
      far, col: randomInt(0, this.cols - 1), y: 0, baseSpeed: 150, trail: 16, seed: 1,
      content: null, stream: 'text', retiring: false, jitter: false, jitterHz: 3, jitterPhase: 0,
    }
    this.resetDrop(drop, initial)
    return drop
  }

  private adjustPopulation(desiredMain: number, desiredFar: number): void {
    for (const far of [false, true] as const) {
      const desired = far ? desiredFar : desiredMain
      let active = 0
      for (const drop of this.drops) if (drop.far === far && !drop.retiring) active += 1
      if (active < desired) {
        let need = desired - active
        for (const drop of this.drops) {
          if (need <= 0) break
          if (drop.far === far && drop.retiring) {
            drop.retiring = false
            need -= 1
          }
        }
        while (need > 0) {
          this.drops.push(this.createDrop(far, !this.initialised))
          need -= 1
        }
      } else if (active > desired) {
        let excess = active - desired
        for (const drop of this.drops) {
          if (excess <= 0) break
          if (drop.far === far && !drop.retiring) {
            drop.retiring = true
            excess -= 1
          }
        }
      }
    }
    this.initialised = true
  }

  // ── simulation ──────────────────────────────────────────────────────────────

  /** Advance the simulation by `dtSec` and draw the frame at `nowMs`. */
  step(dtSec: number, nowMs: number): void {
    this.lastNow = nowMs
    const profile = this.profile()
    const desiredMain = Math.round(this.cols * this.params.density * this.densityScale * profile.densityMul)
    const desiredFar = profile.farLayer
      ? Math.round(this.cols * this.params.farDensity * this.densityScale * profile.densityMul) : 0
    this.adjustPopulation(desiredMain, desiredFar)

    // Drops without text are invisible while they cycle. As soon as characters are pending
    // they pick them up and restart from above the top, so every chunk falls the full height
    // once instead of popping up mid-air or being swallowed near the bottom. Taken
    // characters leave the queue and never come back.
    if (this.hasPendingText()) {
      for (const drop of this.drops) {
        if (drop.content !== null) continue
        if (!this.fillDrop(drop, drop.trail)) break
        drop.y = -drop.trail * this.cellH - Math.random() * this.cellH * 2
      }
    }

    // Periodic tears only while the stage is in the error look (jitterFraction > 0).
    if (this.params.jitterFraction > 0.001 && profile.tear && !this.reduced) {
      if (this.nextPeriodicTearAt === 0) {
        this.nextPeriodicTearAt = nowMs + TEAR_PERIODIC_MIN_MS + Math.random() * (TEAR_PERIODIC_MAX_MS - TEAR_PERIODIC_MIN_MS)
      } else if (nowMs >= this.nextPeriodicTearAt) {
        this.triggerTear(nowMs, TEAR_PERIODIC_DURATION_MS)
        this.nextPeriodicTearAt = nowMs + TEAR_PERIODIC_MIN_MS + Math.random() * (TEAR_PERIODIC_MAX_MS - TEAR_PERIODIC_MIN_MS)
      }
    } else {
      this.nextPeriodicTearAt = 0
    }

    const speedMul = this.params.speedMul * this.speedScale
    const kept: Drop[] = []
    for (const drop of this.drops) {
      drop.y += drop.baseSpeed * speedMul * dtSec
      if (drop.y - drop.trail * this.cellH > this.height + this.cellH) {
        if (drop.retiring) continue
        this.resetDrop(drop, false)
      }
      kept.push(drop)
    }
    this.drops = kept

    for (const pulse of this.pulses) pulse.ageMs += dtSec * 1000
    this.pulses = this.pulses.filter(pulse => pulse.ageMs < pulse.ttlMs)

    this.draw(nowMs)
  }

  // ── sprite sheets ───────────────────────────────────────────────────────────

  /**
   * Atlas set for one palette and one stream. Sheets hold only that stream's distinct
   * characters split into chunks of CONTENT_CHUNK_GLYPHS; just the chunk that received new
   * glyphs is repainted, at most once per CONTENT_REBUILD_MS (the very first build is immediate).
   */
  private atlasFor(palette: Palette, stream: RainStream, nowMs: number): AtlasSet {
    let group = this.atlases.get(palette)
    if (group === undefined) {
      group = { text: emptyAtlasSet(), reasoning: emptyAtlasSet(), tool: emptyAtlasSet() }
      this.atlases.set(palette, group)
    }
    const set = group[stream]
    const buffer = this.buffers[stream]
    const version = buffer.version
    if (set.contentVersion !== version) {
      const unique = buffer.uniqueChars
      if (unique.length === 0) {
        set.contentVersion = version
        return set
      }
      const firstBuild = set.contentChunks.length === 0
      if (!firstBuild && nowMs - set.builtAt <= CONTENT_REBUILD_MS) return set
      const options: AtlasOptions = {
        cellW: this.cellW, cellH: this.cellH, fontSize: this.fontSize, dpr: this.dpr, glow: this.glowSetting,
      }
      const chunkCount = Math.ceil(unique.length / CONTENT_CHUNK_GLYPHS)
      while (set.contentChunks.length > chunkCount) set.contentChunks.pop()
      const tint = streamTint(palette, stream)
      for (let c = 0; c < chunkCount; c += 1) {
        const existing = set.contentChunks[c]
        if (existing !== undefined && existing.glyphCount === CONTENT_CHUNK_GLYPHS) continue
        const chars = unique.slice(c * CONTENT_CHUNK_GLYPHS, (c + 1) * CONTENT_CHUNK_GLYPHS)
        const sheet = buildContentSheet(tint, chars, options)
        if (sheet !== null) set.contentChunks[c] = sheet
      }
      set.contentVersion = version
      set.builtAt = nowMs
    }
    return set
  }

  /** Locate the sprite for one character inside the chunked text atlas. */
  private resolveGlyph(stream: RainStream, set: AtlasSet, ch: string): GlyphSprite | null {
    const index = this.buffers[stream].indexOf(ch)
    if (index === undefined) return null
    const chunkIndex = Math.floor(index / CONTENT_CHUNK_GLYPHS)
    const sheet = set.contentChunks[chunkIndex]
    if (sheet === undefined) return null
    const glyph = index - chunkIndex * CONTENT_CHUNK_GLYPHS
    if (glyph < 0 || glyph >= sheet.glyphCount) return null
    return { sheet, glyph }
  }

  /** Keep at most the two palettes a transition can touch; old ones are dropped. */
  private pruneAtlases(keepA: Palette, keepB: Palette): void {
    if (this.atlases.size <= 2) return
    for (const key of this.atlases.keys()) {
      if (key !== keepA && key !== keepB) this.atlases.delete(key)
    }
  }

  // ── rendering ───────────────────────────────────────────────────────────────

  private draw(nowMs: number): void {
    const ctx = this.ctx
    if (ctx === null || this.width <= 0 || this.height <= 0) return
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.globalCompositeOperation = 'source-over'
    ctx.globalAlpha = 1
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height)
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    const to = this.toPalette
    if (to === null) return
    const from = this.fromPalette ?? to
    const blend = this.blend
    this.pruneAtlases(from, to)
    const hasRain = this.hasContent()
    const layers: { palette: Palette; alpha: number }[] = []
    if (hasRain) {
      if (from === to || blend >= 1) layers.push({ palette: to, alpha: 1 })
      else if (blend <= 0) layers.push({ palette: from, alpha: 1 })
      else {
        // Palette transition: crossfade baked sprite sheets of the two endpoint palettes.
        layers.push({ palette: from, alpha: 1 - blend })
        layers.push({ palette: to, alpha: blend })
      }
    }
    ctx.globalCompositeOperation = 'lighter'
    // Back to front on the same additive layer: lattice backdrop, then rain text.
    drawLaserGrid(ctx, {
      width: this.width,
      height: this.height,
      timeSec: nowMs / 1000,
      from,
      to,
      blend,
      glow: this.glowSetting,
      params: this.laser,
    })
    for (const layer of layers) this.drawWorld(ctx, layer.palette, layer.alpha, nowMs)
    ctx.globalCompositeOperation = 'source-over'
    ctx.globalAlpha = 1
  }

  /**
   * True while any drop or pulse still carries characters. The pending queue may already be
   * empty while the last chunks are still on their way down; those must keep being drawn
   * until they leave the bottom. Once nothing carries characters the canvas stays blank.
   */
  private hasContent(): boolean {
    for (const drop of this.drops) if (drop.content !== null) return true
    for (const pulse of this.pulses) if (pulse.chars !== null) return true
    return false
  }

  private drawWorld(ctx: CanvasRenderingContext2D, palette: Palette, weight: number, nowMs: number): void {
    const profile = this.profile()
    const errorJitter = MODE_RAIN.error.jitterFraction
    const jitterAmp = profile.jitter && errorJitter > 0 ? clamp01(this.params.jitterFraction / errorJitter) : 0
    const tearF = profile.tear && nowMs < this.tearUntil && this.tearDuration > 0
      ? clamp01((this.tearUntil - nowMs) / this.tearDuration) : 0
    const tearShiftMax = tearF > 0 ? Math.max(1, Math.round(4 * tearF)) : 0
    const bucket = Math.floor(nowMs / TEAR_BUCKET_MS)
    const sets: Record<RainStream, AtlasSet> = {
      text: this.atlasFor(palette, 'text', nowMs),
      reasoning: this.atlasFor(palette, 'reasoning', nowMs),
      tool: this.atlasFor(palette, 'tool', nowMs),
    }
    // far layer first so the brighter main layer draws on top
    for (const pass of [1, 0] as const) {
      const far = pass === 1
      for (const drop of this.drops) {
        if (drop.far !== far) continue
        this.drawColumn(ctx, sets[drop.stream], drop, far, weight, nowMs, jitterAmp, tearShiftMax, bucket)
      }
    }
    this.drawPulses(ctx, sets, weight, nowMs, bucket)
  }

  private drawColumn(
    ctx: CanvasRenderingContext2D,
    set: AtlasSet,
    drop: Drop,
    far: boolean,
    weight: number,
    nowMs: number,
    jitterAmp: number,
    tearShiftMax: number,
    bucket: number,
  ): void {
    const xBase = drop.col * this.cellW
    const trail = drop.trail
    const content = drop.content
    if (content === null) return
    let jitter = 0
    if (!far && jitterAmp > 0 && drop.jitter) {
      jitter = Math.sin((nowMs / 1000) * Math.PI * 2 * drop.jitterHz + drop.jitterPhase) * RAIN_BASE.errorJitterPx * jitterAmp
    }
    const layerAlpha = far ? 0.5 : 0.92
    for (let i = 0; i < trail; i += 1) {
      const cellY = drop.y - i * this.cellH
      if (cellY < -this.cellH || cellY > this.height) continue
      const fromBottom = this.height - cellY
      if (fromBottom <= 0) continue
      const fadeTrail = Math.pow(1 - i / trail, 1.45)
      const fadeBottom = fromBottom >= BOTTOM_FADE_PX ? 1 : fromBottom / BOTTOM_FADE_PX
      const alpha = fadeTrail * fadeBottom * layerAlpha * weight
      if (alpha <= 0.012) continue
      const ch = i < content.length ? content[content.length - 1 - i] : undefined
      if (ch === undefined) continue
      const sprite = this.resolveGlyph(drop.stream, set, ch)
      if (sprite === null) continue
      const sheet = sprite.sheet
      const row = variantRow(far, i, trail)
      // Text sheets carry rows 0..3 only; far rows 4/5 (deep/mid) map onto rows 0/1.
      const spriteRow = row >= 4 ? row - 4 : row
      let offsetX = 0
      if (tearShiftMax > 0) {
        const band = Math.floor((cellY + 8192) / TEAR_BAND_PX)
        offsetX = Math.round((hash01(this.tearSeed, band, bucket) * 2 - 1) * tearShiftMax)
      }
      ctx.globalAlpha = clamp01(alpha)
      ctx.drawImage(
        sheet.canvas,
        sprite.glyph * sheet.slotW, spriteRow * sheet.slotH, sheet.slotW, sheet.slotH,
        xBase + jitter + offsetX - sheet.padCss, cellY - sheet.padCss,
        this.cellW + sheet.padCss * 2, this.cellH + sheet.padCss * 2,
      )
    }
  }

  private drawPulses(
    ctx: CanvasRenderingContext2D,
    sets: Record<RainStream, AtlasSet>,
    weight: number,
    nowMs: number,
    bucket: number,
  ): void {
    for (const pulse of this.pulses) {
      const progress = clamp01(pulse.ageMs / pulse.ttlMs)
      const fade = Math.pow(1 - progress, 1.2) * weight
      if (fade <= 0.012) continue
      const headY = pulse.y + pulse.speed * (pulse.ageMs / 1000)
      const chars = pulse.chars
      if (chars === null) continue
      for (let i = 0; i < pulse.trail; i += 1) {
        const cellY = headY - i * this.cellH
        if (cellY < -this.cellH || cellY > this.height) continue
        const fromBottom = this.height - cellY
        if (fromBottom <= 0) continue
        const fadeBottom = fromBottom >= BOTTOM_FADE_PX ? 1 : fromBottom / BOTTOM_FADE_PX
        const trailFade = Math.pow(1 - i / pulse.trail, 1.35)
        const alpha = fade * fadeBottom * trailFade * 0.9
        if (alpha <= 0.012) continue
        const ch = i < chars.length ? chars[chars.length - 1 - i] : undefined
        if (ch === undefined) continue
        const sprite = this.resolveGlyph(pulse.stream, sets[pulse.stream], ch)
        if (sprite === null) continue
        const sheet = sprite.sheet
        const row = variantRow(false, i, pulse.trail)
        // A short horizontal sweep marks the pulse as a single line dropping in.
        const sweep = Math.round((hash01(pulse.seed, bucket, 7) * 2 - 1) * 1.5)
        ctx.globalAlpha = clamp01(alpha)
        ctx.drawImage(
          sheet.canvas,
          sprite.glyph * sheet.slotW, row * sheet.slotH, sheet.slotW, sheet.slotH,
          pulse.x + sweep - sheet.padCss, cellY - sheet.padCss,
          this.cellW + sheet.padCss * 2, this.cellH + sheet.padCss * 2,
        )
      }
    }
  }

  /**
   * Static frame for reduced-motion / paused states: deterministic, sparse text columns per
   * stream (answer palette, violet reasoning, amber tool calls), no glow, no animation, no
   * decorative glyphs. Each stream paints its pending queue, or — once drained into drops —
   * its characters still falling on screen; when nothing remains the canvas stays blank.
   * The semantic colours and DOM panels stay intact.
   */
  renderStill(): void {
    const ctx = this.ctx
    if (ctx === null || this.width <= 0 || this.height <= 0) return
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.globalCompositeOperation = 'source-over'
    ctx.globalAlpha = 1
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height)
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    const palette = this.toPalette
    if (palette === null) return
    // Reduced motion freezes the lattice at a fixed instant under the static text columns:
    // the full motif, no motion.
    ctx.globalCompositeOperation = 'lighter'
    drawLaserGrid(ctx, {
      width: this.width,
      height: this.height,
      timeSec: LASER_GRID.stillTimeSec,
      from: palette,
      to: palette,
      blend: 1,
      glow: this.glowSetting,
      params: this.laser,
    })
    ctx.globalCompositeOperation = 'source-over'
    ctx.globalAlpha = 1
    // Per stream, pending characters come first; if that queue is empty, fall back to the
    // characters still travelling inside live drops/pulses so enabling reduced motion
    // mid-rain keeps showing them instead of blanking the stage early.
    const sources: StillSource[] = []
    for (const stream of RAIN_STREAMS) {
      const buffer = this.buffers[stream]
      if (buffer.length > 0) {
        sources.push({ stream, usePending: true, chars: [] })
        continue
      }
      const inFlight: string[] = []
      for (const drop of this.drops) {
        if (drop.stream === stream && drop.content !== null) for (const ch of drop.content) inFlight.push(ch)
      }
      for (const pulse of this.pulses) {
        if (pulse.stream === stream && pulse.chars !== null) for (const ch of pulse.chars) inFlight.push(ch)
      }
      if (inFlight.length > 0) sources.push({ stream, usePending: false, chars: inFlight })
    }
    if (sources.length === 0) return
    const clock = clockNow()
    this.lastNow = clock
    const sets: Record<RainStream, AtlasSet> = {
      text: this.atlasFor(palette, 'text', clock),
      reasoning: this.atlasFor(palette, 'reasoning', clock),
      tool: this.atlasFor(palette, 'tool', clock),
    }
    if (sources.every(source => sets[source.stream].contentChunks.length === 0)) return
    for (let col = 0; col < this.cols; col += 1) {
      if (hash01(col, 17, 3) < 0.22) continue
      const source = sources[col % sources.length]
      if (source === undefined) continue
      const set = sets[source.stream]
      if (set.contentChunks.length === 0) continue
      const buffer = this.buffers[source.stream]
      const total = source.usePending ? buffer.length : source.chars.length
      if (total === 0) continue
      const trail = 6 + Math.floor(hash01(col, 5, 9) * 9)
      const headY = hash01(col, 2, 7) * (this.height + 30) - 15
      const start = Math.floor(hash01(col, 3, 5) * total)
      for (let i = 0; i < trail; i += 1) {
        const cellY = headY - i * this.cellH
        if (cellY < -this.cellH || cellY > this.height) continue
        const position = start + trail - 1 - i
        const ch = source.usePending
          ? buffer.at(position)
          : source.chars[((position % total) + total) % total]
        if (ch === undefined) continue
        const sprite = this.resolveGlyph(source.stream, set, ch)
        if (sprite === null) continue
        const sheet = sprite.sheet
        const row = variantRow(false, i, trail)
        ctx.globalAlpha = Math.pow(1 - i / trail, 1.4) * STILL_ALPHA
        ctx.drawImage(
          sheet.canvas,
          sprite.glyph * sheet.slotW, row * sheet.slotH, sheet.slotW, sheet.slotH,
          col * this.cellW - sheet.padCss, cellY - sheet.padCss,
          this.cellW + sheet.padCss * 2, this.cellH + sheet.padCss * 2,
        )
      }
    }
    ctx.globalAlpha = 1
  }

  /** Drop all references so a disposed session cannot keep drawing. */
  dispose(): void {
    this.drops = []
    this.pulses = []
    for (const stream of RAIN_STREAMS) this.buffers[stream].clear()
    this.fillCursor = 0
    this.pulseCursor = 0
    this.atlases.clear()
    this.fromPalette = null
    this.toPalette = null
    this.initialised = false
  }
}
