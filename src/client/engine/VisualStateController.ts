// Time-driven visual state machine.
//
// Semantic mode (idle / active / review / error) comes from the host-authoritative model; this
// controller only decides how the *visuals* travel there: theme colours interpolate in OKLab,
// rain parameters interpolate numerically, and a redirect in mid-flight starts from the
// currently interpolated value instead of snapping back to a palette endpoint. The rain cadence
// is a pure function of the mode: idle is calm, active is brisk, review is slower, error is fast.
import type { MatrixMode } from '../../shared/types.ts'
import { PALETTES, PALETTE_ROLES, mixPalette, type Palette } from '../../shared/palette.ts'
import {
  EASINGS, MODE_RAIN, RAIN_MS, THEME_MS, mixRainParams, transitionKey, type RainParams,
} from '../../shared/motion.ts'

export interface ThemeState {
  /** Palette the fade starts from (a settled palette or a mid-transition mix). */
  readonly from: Palette
  /** Palette it travels to. */
  readonly to: Palette
  /** Eased 0..1; 1 means fully at `to`. */
  readonly blend: number
}

export interface VisualSnapshot {
  /** Semantic target mode. */
  readonly target: MatrixMode
  /** Palette crossfade inputs for the canvas and CSS variables. */
  readonly theme: ThemeState
  /** Current interpolated rain parameters. */
  readonly rain: RainParams
  readonly themeActive: boolean
  readonly rainActive: boolean
  /** Timestamp at which the stage most recently entered `error` (for the entry tear/flash). */
  readonly enteredErrorAt: number | null
  /** Monotonic counter bumped on every accepted target change (lets the UI detect re-entries). */
  readonly revision: number
}

interface TimedTheme {
  readonly from: Palette
  readonly to: Palette
  readonly startedAt: number
  readonly durationMs: number
}

interface TimedRain {
  readonly from: RainParams
  readonly to: RainParams
  readonly startedAt: number
  readonly durationMs: number
}

function progressAt(now: number, startedAt: number, durationMs: number): number {
  if (!(durationMs > 0)) return 1
  const raw = (now - startedAt) / durationMs
  if (!(raw > 0)) return 0
  return raw >= 1 ? 1 : raw
}

/** Target rain parameters for a mode. */
export function desiredRainParams(mode: MatrixMode): RainParams {
  return MODE_RAIN[mode]
}

/** Duration of the palette crossfade when the user changes a stage colour. */
export const PALETTE_SWITCH_MS = 220

function samePalette(a: Palette, b: Palette): boolean {
  if (a === b) return true
  for (const role of PALETTE_ROLES) {
    if (a[role] !== b[role]) return false
  }
  return true
}

export class VisualStateController {
  private mode: MatrixMode
  private theme: TimedTheme | null = null
  private rain: TimedRain | null = null
  private enteredErrorAt: number | null = null
  private revision = 0
  private palettes: Readonly<Record<MatrixMode, Palette>>

  constructor(initial: MatrixMode = 'idle', palettes: Readonly<Record<MatrixMode, Palette>> = PALETTES) {
    this.mode = initial
    this.palettes = palettes
  }

  get target(): MatrixMode {
    return this.mode
  }

  /**
   * Swap the colour set (user edits a stage colour). Returns false when every role already
   * matches, so unrelated config edits never restart a colour fade. When colours did change the
   * current on-screen palette (including a mid-flight mix) fades to the new target palette.
   */
  setPalettes(next: Readonly<Record<MatrixMode, Palette>>, now: number): boolean {
    const modes: readonly MatrixMode[] = ['idle', 'active', 'review', 'error']
    if (modes.every(mode => samePalette(this.palettes[mode], next[mode]))) return false
    const from = this.currentPalette(now)
    this.palettes = next
    this.revision += 1
    const to = next[this.mode]
    this.theme = samePalette(from, to) ? null : { from, to, startedAt: now, durationMs: PALETTE_SWITCH_MS }
    return true
  }

  /** Palette currently on screen at `now` (no easing applied twice; already interpolated). */
  currentPalette(now: number): Palette {
    const theme = this.theme
    if (theme === null) return this.palettes[this.mode]
    const blend = EASINGS.standard(progressAt(now, theme.startedAt, theme.durationMs))
    return blend >= 1 ? theme.to : mixPalette(theme.from, theme.to, blend)
  }

  private currentRain(now: number): RainParams {
    const rain = this.rain
    if (rain === null) return desiredRainParams(this.mode)
    const blend = EASINGS.standard(progressAt(now, rain.startedAt, rain.durationMs))
    return blend >= 1 ? rain.to : mixRainParams(rain.from, rain.to, blend)
  }

  /**
   * Change the semantic target. Returns true only when the target actually changed, so a
   * repeated event for the same mode never replays an entrance animation.
   */
  setTarget(next: MatrixMode, now: number): boolean {
    if (next === this.mode) return false
    const previous = this.mode
    const fromPalette = this.currentPalette(now)
    const fromRain = this.currentRain(now)
    this.mode = next
    this.revision += 1
    if (next === 'error') this.enteredErrorAt = now
    else this.enteredErrorAt = null
    const key = transitionKey(previous, next)
    const themeMs = THEME_MS[key]
    const targetPalette = this.palettes[next]
    this.theme = themeMs > 0 && !samePalette(fromPalette, targetPalette)
      ? { from: fromPalette, to: targetPalette, startedAt: now, durationMs: themeMs }
      : null
    const rainMs = RAIN_MS[key]
    const toRain = desiredRainParams(next)
    this.rain = rainMs > 0 ? { from: fromRain, to: toRain, startedAt: now, durationMs: rainMs } : null
    return true
  }

  /** Jump straight to the target (reduced motion, or first paint of a restored session). */
  finish(): void {
    this.theme = null
    this.rain = null
  }

  snapshot(now: number): VisualSnapshot {
    const theme = this.theme
    let themeState: ThemeState
    let themeActive = false
    if (theme === null) {
      const settled = this.palettes[this.mode]
      themeState = { from: settled, to: settled, blend: 1 }
    } else {
      const linear = progressAt(now, theme.startedAt, theme.durationMs)
      if (linear >= 1) {
        this.theme = null
        const settled = this.palettes[this.mode]
        themeState = { from: settled, to: settled, blend: 1 }
      } else {
        themeActive = true
        themeState = { from: theme.from, to: theme.to, blend: EASINGS.standard(linear) }
      }
    }
    const rain = this.rain
    let rainParams: RainParams
    let rainActive = false
    if (rain === null) {
      rainParams = desiredRainParams(this.mode)
    } else {
      const linear = progressAt(now, rain.startedAt, rain.durationMs)
      if (linear >= 1) {
        this.rain = null
        rainParams = rain.to
      } else {
        rainActive = true
        rainParams = mixRainParams(rain.from, rain.to, EASINGS.standard(linear))
      }
    }
    return {
      target: this.mode,
      theme: themeState,
      rain: rainParams,
      themeActive,
      rainActive,
      enteredErrorAt: this.enteredErrorAt,
      revision: this.revision,
    }
  }
}
