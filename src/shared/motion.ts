// Motion tokens shared by CSS (durations mirrored as custom properties) and the JS drivers.
import type { MatrixMode } from './types.ts'

export type BezierTuple = readonly [number, number, number, number]

/** Canonical easing curves of the design. */
export const EASE: Readonly<Record<'settle' | 'enter' | 'standard' | 'exit', BezierTuple>> = {
  settle: [0.16, 1, 0.3, 1],
  enter: [0.22, 1, 0.36, 1],
  standard: [0.4, 0, 0.2, 1],
  exit: [0.4, 0, 1, 1],
}

/** Evaluate a CSS cubic-bezier(x1, y1, x2, y2) at progress x ∈ [0, 1]. */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): (x: number) => number {
  const cx = 3 * x1
  const bx = 3 * (x2 - x1) - cx
  const ax = 1 - cx - bx
  const cy = 3 * y1
  const by = 3 * (y2 - y1) - cy
  const ay = 1 - cy - by
  const sampleX = (t: number): number => ((ax * t + bx) * t + cx) * t
  const sampleY = (t: number): number => ((ay * t + by) * t + cy) * t
  const sampleDX = (t: number): number => (3 * ax * t + 2 * bx) * t + cx
  return (x: number): number => {
    if (!(x > 0)) return 0
    if (x >= 1) return 1
    let t = x
    let refined = false
    for (let i = 0; i < 8; i += 1) {
      const error = sampleX(t) - x
      if (Math.abs(error) < 1e-6) {
        refined = true
        break
      }
      const d = sampleDX(t)
      if (Math.abs(d) < 1e-6) break
      t -= error / d
      if (t < 0 || t > 1) {
        t = x
        break
      }
    }
    if (!refined) {
      let lo = 0
      let hi = 1
      t = Math.min(1, Math.max(0, t))
      for (let i = 0; i < 16; i += 1) {
        const value = sampleX(t)
        if (Math.abs(value - x) < 1e-6) break
        if (value < x) lo = t
        else hi = t
        t = (lo + hi) / 2
      }
    }
    return sampleY(t)
  }
}

export const EASINGS = {
  settle: cubicBezier(...EASE.settle),
  enter: cubicBezier(...EASE.enter),
  standard: cubicBezier(...EASE.standard),
  exit: cubicBezier(...EASE.exit),
} as const

export type TransitionKey = `${MatrixMode}>${MatrixMode}`

/** Stage colour transition duration in ms, per ordered mode pair. */
export const THEME_MS: Readonly<Record<TransitionKey, number>> = {
  'idle>idle': 0,
  'active>active': 0,
  'review>review': 0,
  'error>error': 0,
  'idle>active': 420,
  'active>idle': 620,
  'idle>review': 460,
  'review>idle': 440,
  'idle>error': 260,
  'error>idle': 560,
  'active>review': 360,
  'review>active': 360,
  'active>error': 240,
  'error>active': 420,
  'review>error': 260,
  'error>review': 380,
}

/** Rain layer parameter transition (speed, density, trail length) in ms. */
export const RAIN_MS: Readonly<Record<TransitionKey, number>> = {
  'idle>idle': 600,
  'active>active': 600,
  'review>review': 600,
  'error>error': 600,
  'idle>active': 600,
  'active>idle': 700,
  'idle>review': 600,
  'review>idle': 600,
  'idle>error': 420,
  'error>idle': 700,
  'active>review': 520,
  'review>active': 520,
  'active>error': 360,
  'error>active': 560,
  'review>error': 420,
  'error>review': 600,
}

export function transitionKey(from: MatrixMode, to: MatrixMode): TransitionKey {
  return `${from}>${to}`
}

/** UI and rain timing tokens (ms unless noted). CSS mirrors the decorative subset. */
export const MOTION = {
  lineEnterMs: 480,
  lineEnterMaxMs: 560,
  lineEnterOffsetPx: 18,
  lineStaggerMs: 40,
  lineStaggerCapMs: 220,
  lineExitMs: 180,
  panelEnterMs: 320,
  panelEnterDelayMs: 100,
  panelEnterOffsetPx: 12,
  panelExitMs: 180,
  backdropMs: 180,
  completionEnterMs: 480,
  completionExitMs: 220,
  completionCopyFlashMs: 1800,
  completionSweepMs: 5200,
  cardEnterMs: 260,
  cardExitMs: 220,
  cardOffsetPx: 6,
  flashMs: 90,
  /** How long a finished/failed tool result stays in the activity pill. */
  toolFlashMs: 1600,
  textColorMs: 160,
  bottomFadePx: 80,
  rainParamsMs: 2400,
  decodeStepMinMs: 12,
  decodeStepMaxMs: 18,
  decodeLineCapMs: 220,
  trailFadeMinMs: 420,
  trailFadeMaxMs: 650,
  trailDropMinPx: 60,
  trailDropMaxPx: 140,
  errorTearInMs: 120,
  errorTearIntervalMinMs: 8000,
  errorTearIntervalMaxMs: 12000,
  errorTearMaxMs: 100,
  errorFlashMs: 90,
  mountFadeMs: 240,
} as const

export interface RainParams {
  /** Multiplier on base fall speed (110–210 px/s). */
  readonly speedMul: number
  /** Fraction of column slots active. */
  readonly density: number
  /** Trail length in glyph cells. */
  readonly trailMin: number
  readonly trailMax: number
  /** Far layer fraction of column slots. */
  readonly farDensity: number
  /** Far layer speed relative to the main layer (55–110 px/s vs 110–210 px/s). */
  readonly farSpeedMul: number
  /** Fraction of columns jittering horizontally while in error mode (0 = none). */
  readonly jitterFraction: number
}

export const MODE_RAIN: Readonly<Record<MatrixMode, RainParams>> = {
  idle: { speedMul: 0.85, density: 0.55, trailMin: 12, trailMax: 28, farDensity: 0.25, farSpeedMul: 0.5, jitterFraction: 0 },
  active: { speedMul: 1.15, density: 0.70, trailMin: 12, trailMax: 28, farDensity: 0.25, farSpeedMul: 0.5, jitterFraction: 0 },
  review: { speedMul: 0.55, density: 0.35, trailMin: 16, trailMax: 30, farDensity: 0.15, farSpeedMul: 0.5, jitterFraction: 0 },
  error: { speedMul: 1.45, density: 0.80, trailMin: 8, trailMax: 18, farDensity: 0.25, farSpeedMul: 0.5, jitterFraction: 0.08 },
}

export const RAIN_BASE = {
  speedMin: 110,
  speedMax: 210,
  farSpeedMin: 55,
  farSpeedMax: 110,
  speedJitter: 0.15,
  cellWidth: 16,
  cellHeight: 18,
  narrowCellWidth: 12,
  narrowCellHeight: 15,
  narrowBreakpointPx: 720,
  fontSize: 14,
  narrowFontSize: 11,
  pulseRatePerSec: 7,
  maxCharsPerFrame: 24,
  errorJitterPx: 2,
  errorJitterHzMin: 2,
  errorJitterHzMax: 4,
  errorFlashMaxAlpha: 0.12,
} as const

/** Interpolate rain params linearly (parameter blending is not colour, so plain lerp is correct). */
export function mixRainParams(from: RainParams, to: RainParams, t: number): RainParams {
  if (!(t > 0)) return from
  if (t >= 1) return to
  const lerp = (a: number, b: number): number => a + (b - a) * t
  return {
    speedMul: lerp(from.speedMul, to.speedMul),
    density: lerp(from.density, to.density),
    trailMin: lerp(from.trailMin, to.trailMin),
    trailMax: lerp(from.trailMax, to.trailMax),
    farDensity: lerp(from.farDensity, to.farDensity),
    farSpeedMul: lerp(from.farSpeedMul, to.farSpeedMul),
    jitterFraction: lerp(from.jitterFraction, to.jitterFraction),
  }
}

/** Delay for the i-th line of a freshly arrived batch, capped so long outputs never crawl. */
export function lineDelayMs(indexInBatch: number): number {
  const delay = Math.max(0, indexInBatch) * MOTION.lineStaggerMs
  return Math.min(MOTION.lineStaggerCapMs, delay)
}
