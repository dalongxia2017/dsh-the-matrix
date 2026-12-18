// Plugin configuration: defaults, limits and a tolerant normalizer (invalid → default, out of range → clamp).
import type { MatrixMode } from './types.ts'

export type GlowSetting = 'auto' | 'on' | 'off'
export type ReducedMotionSetting = 'system' | 'on' | 'off'
export type QualitySetting = 'auto' | 'high' | 'medium' | 'low'
export type ReviewPresentation = 'floating' | 'modal'

/** Primary colour (rainMid) per semantic stage; the other palette roles are derived from it in OKLab. */
export type StageColors = Readonly<Record<MatrixMode, string>>

/** Background laser-grid tuning: wobble amplitude, flow speed and lattice spacing, all relative to the built-in look. */
export interface GridTuning {
  readonly waveAmplitude: number
  readonly waveSpeed: number
  readonly spacingScale: number
}

export interface MatrixConfig {
  readonly appearance: {
    readonly speedScale: number
    readonly densityScale: number
    readonly glyphScale: number
    readonly glow: GlowSetting
    readonly colors: StageColors
    readonly grid: GridTuning
  }
  readonly motion: {
    readonly reducedMotion: ReducedMotionSetting
    readonly pauseWhenHidden: boolean
    readonly fpsCap: 30 | 60
  }
  readonly quality: QualitySetting
  readonly review: {
    readonly presentation: ReviewPresentation
  }
  readonly error: {
    readonly detailsExpanded: boolean
  }
}

/** The appearance section is hot-reloadable through the DSH plugin configuration page (volatile on the Host). */
export type AppearanceConfig = MatrixConfig['appearance']

export const CONFIG_LIMITS = {
  speedScale: { min: 0.5, max: 1.5, fallback: 1.0 },
  densityScale: { min: 0.4, max: 1.0, fallback: 1.0 },
  glyphScale: { min: 0.5, max: 2.0, fallback: 1.0 },
  waveAmplitude: { min: 0.0, max: 3.0, fallback: 1.0 },
  waveSpeed: { min: 0.0, max: 3.0, fallback: 1.0 },
  spacingScale: { min: 0.5, max: 2.0, fallback: 1.0 },
} as const

/** Built-in primary colours: equal to each palette's rainMid, so the default look stays pixel-identical. */
export const DEFAULT_STAGE_COLORS: StageColors = {
  idle: '#10B981',
  active: '#1E90FF',
  review: '#EAB308',
  error: '#E0243D',
}

export const DEFAULT_GRID_TUNING: GridTuning = {
  waveAmplitude: 1.0,
  waveSpeed: 1.0,
  spacingScale: 1.0,
}

export const DEFAULT_CONFIG: MatrixConfig = {
  appearance: {
    speedScale: 1.0,
    densityScale: 1.0,
    glyphScale: 1.0,
    glow: 'auto',
    colors: { ...DEFAULT_STAGE_COLORS },
    grid: { ...DEFAULT_GRID_TUNING },
  },
  motion: {
    reducedMotion: 'system',
    pauseWhenHidden: true,
    fpsCap: 60,
  },
  quality: 'auto',
  review: {
    presentation: 'floating',
  },
  error: {
    detailsExpanded: false,
  },
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** DSH hands volatile fields over as `{ get() }` references; read the current snapshot when present. */
function unwrapVolatile(value: unknown): unknown {
  if (typeof value === 'object' && value !== null && typeof (value as { get?: unknown }).get === 'function') {
    try {
      return (value as { get(): unknown }).get()
    } catch {
      return undefined
    }
  }
  return value
}

function section(raw: Record<string, unknown>, key: string): Record<string, unknown> {
  const value = unwrapVolatile(raw[key])
  return isRecord(value) ? value : {}
}

function pickNumber(raw: unknown, limit: { min: number; max: number; fallback: number }): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return limit.fallback
  return Math.min(limit.max, Math.max(limit.min, raw))
}

function pickEnum<T extends string | number>(raw: unknown, allowed: readonly T[], fallback: T): T {
  return (typeof raw === 'string' || typeof raw === 'number') && (allowed as readonly (string | number)[]).includes(raw) ? raw as T : fallback
}

function pickBoolean(raw: unknown, fallback: boolean): boolean {
  return typeof raw === 'boolean' ? raw : fallback
}

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/

/** Accept only 6-digit hex colours; normalize to upper case so defaults compare exactly. */
function pickColor(raw: unknown, fallback: string): string {
  return typeof raw === 'string' && HEX_COLOR.test(raw.trim()) ? raw.trim().toUpperCase() : fallback
}

/**
 * Resolve any untrusted/partial config into a complete, clamped MatrixConfig.
 * Never throws: wrong types fall back to defaults, numbers are clamped into range.
 */
export function normalizeConfig(raw: unknown): MatrixConfig {
  const unwrapped = unwrapVolatile(raw)
  const root = isRecord(unwrapped) ? unwrapped : {}
  const appearance = section(root, 'appearance')
  const colors = section(appearance, 'colors')
  const grid = section(appearance, 'grid')
  const motion = section(root, 'motion')
  const review = section(root, 'review')
  const error = section(root, 'error')
  const defaults = DEFAULT_CONFIG
  return {
    appearance: {
      speedScale: pickNumber(appearance.speedScale, CONFIG_LIMITS.speedScale),
      densityScale: pickNumber(appearance.densityScale, CONFIG_LIMITS.densityScale),
      glyphScale: pickNumber(appearance.glyphScale, CONFIG_LIMITS.glyphScale),
      glow: pickEnum(appearance.glow, ['auto', 'on', 'off'] as const, defaults.appearance.glow),
      colors: {
        idle: pickColor(colors.idle, defaults.appearance.colors.idle),
        active: pickColor(colors.active, defaults.appearance.colors.active),
        review: pickColor(colors.review, defaults.appearance.colors.review),
        error: pickColor(colors.error, defaults.appearance.colors.error),
      },
      grid: {
        waveAmplitude: pickNumber(grid.waveAmplitude, CONFIG_LIMITS.waveAmplitude),
        waveSpeed: pickNumber(grid.waveSpeed, CONFIG_LIMITS.waveSpeed),
        spacingScale: pickNumber(grid.spacingScale, CONFIG_LIMITS.spacingScale),
      },
    },
    motion: {
      reducedMotion: pickEnum(motion.reducedMotion, ['system', 'on', 'off'] as const, defaults.motion.reducedMotion),
      pauseWhenHidden: pickBoolean(motion.pauseWhenHidden, defaults.motion.pauseWhenHidden),
      fpsCap: pickEnum(motion.fpsCap, [30, 60] as const, defaults.motion.fpsCap),
    },
    quality: pickEnum(root.quality, ['auto', 'high', 'medium', 'low'] as const, defaults.quality),
    review: {
      presentation: pickEnum(review.presentation, ['floating', 'modal'] as const, defaults.review.presentation),
    },
    error: {
      detailsExpanded: pickBoolean(error.detailsExpanded, defaults.error.detailsExpanded),
    },
  }
}
