// Pure draft model for the plugin's appearance configuration page.
// Turns the live appearance section into editable text fields, validates them and builds
// path-addressed settings operations for the Host. No React or DOM access here.
import { CONFIG_LIMITS, normalizeConfig, type AppearanceConfig, type GlowSetting } from '../../shared/config.ts'
import type { MatrixMode } from '../../shared/types.ts'

export const STAGE_COLOR_MODES: readonly MatrixMode[] = ['idle', 'active', 'review', 'error']

export type NumericFieldKey = 'speedScale' | 'densityScale' | 'glyphScale' | 'waveAmplitude' | 'waveSpeed' | 'spacingScale'

export interface NumericFieldSpec {
  readonly key: NumericFieldKey
  /** i18n key for the visible label. */
  readonly labelKey: string
  /** i18n key for the helper line below the control. */
  readonly hintKey: string
  readonly min: number
  readonly max: number
  readonly step: number
  /** Settings path below the `appearance` section. */
  readonly path: readonly string[]
}

export const NUMERIC_FIELDS: readonly NumericFieldSpec[] = [
  { key: 'speedScale', labelKey: 'config.speedScale', hintKey: 'config.speedScaleHint', ...CONFIG_LIMITS.speedScale, step: 0.05, path: ['speedScale'] },
  { key: 'densityScale', labelKey: 'config.densityScale', hintKey: 'config.densityScaleHint', ...CONFIG_LIMITS.densityScale, step: 0.05, path: ['densityScale'] },
  { key: 'glyphScale', labelKey: 'config.glyphScale', hintKey: 'config.glyphScaleHint', ...CONFIG_LIMITS.glyphScale, step: 0.05, path: ['glyphScale'] },
  { key: 'waveAmplitude', labelKey: 'config.waveAmplitude', hintKey: 'config.waveAmplitudeHint', ...CONFIG_LIMITS.waveAmplitude, step: 0.05, path: ['grid', 'waveAmplitude'] },
  { key: 'waveSpeed', labelKey: 'config.waveSpeed', hintKey: 'config.waveSpeedHint', ...CONFIG_LIMITS.waveSpeed, step: 0.05, path: ['grid', 'waveSpeed'] },
  { key: 'spacingScale', labelKey: 'config.spacingScale', hintKey: 'config.spacingScaleHint', ...CONFIG_LIMITS.spacingScale, step: 0.05, path: ['grid', 'spacingScale'] },
]

export const GLOW_SETTINGS: readonly GlowSetting[] = ['auto', 'on', 'off']

export type NumericFieldValues = Readonly<Record<NumericFieldKey, string>>

export interface AppearanceDraft {
  /** Raw text for numeric fields so partial/invalid input can be shown and corrected. */
  readonly numbers: NumericFieldValues
  readonly glow: GlowSetting
  readonly colors: Readonly<Record<MatrixMode, string>>
}

export type SettingsPathOp =
  | { readonly op: 'set'; readonly path: readonly string[]; readonly value: unknown }
  | { readonly op: 'unset'; readonly path: readonly string[] }

export interface DraftIssue {
  /** Field identifier: a numeric key (`speedScale`, `waveAmplitude`, …) or `color:<mode>`. */
  readonly field: string
  readonly messageKey: string
  readonly labelKey: string
  readonly params?: Readonly<Record<string, string | number>>
}

export interface BuiltAppearance {
  readonly ops: readonly SettingsPathOp[]
  readonly invalid: readonly DraftIssue[]
  /** Parsed draft when every field is valid; null while anything is invalid. */
  readonly value: AppearanceConfig | null
}

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/

/** Trim and round to the precision the form displays (two decimals). */
export function formatDraftNumber(value: number): string {
  if (!Number.isFinite(value)) return ''
  return String(Math.round(value * 100) / 100)
}

export function normalizeHexColor(raw: string): string | null {
  const trimmed = raw.trim()
  return HEX_COLOR.test(trimmed) ? trimmed.toUpperCase() : null
}

function numberFieldValue(appearance: AppearanceConfig, key: NumericFieldKey): number {
  switch (key) {
    case 'speedScale': return appearance.speedScale
    case 'densityScale': return appearance.densityScale
    case 'glyphScale': return appearance.glyphScale
    case 'waveAmplitude': return appearance.grid.waveAmplitude
    case 'waveSpeed': return appearance.grid.waveSpeed
    case 'spacingScale': return appearance.grid.spacingScale
  }
}

/** Parse one numeric draft field; null when empty, non-numeric or outside the documented range. */
export function parseDraftNumber(spec: NumericFieldSpec, raw: string): number | null {
  const trimmed = raw.trim()
  if (trimmed === '') return null
  const parsed = Number(trimmed)
  if (!Number.isFinite(parsed)) return null
  if (parsed < spec.min || parsed > spec.max) return null
  const rounded = Math.round(parsed * 100) / 100
  return Math.min(spec.max, Math.max(spec.min, rounded))
}

/** Value a range slider should show while the text field holds invalid input. */
export function sliderValue(spec: NumericFieldSpec, raw: string): number {
  const parsed = parseDraftNumber(spec, raw)
  if (parsed !== null) return parsed
  const asNumber = Number(raw.trim())
  if (raw.trim() === '' || !Number.isFinite(asNumber)) return spec.min
  return Math.min(spec.max, Math.max(spec.min, asNumber))
}

export function appearanceToDraft(appearance: AppearanceConfig): AppearanceDraft {
  return {
    numbers: {
      speedScale: formatDraftNumber(appearance.speedScale),
      densityScale: formatDraftNumber(appearance.densityScale),
      glyphScale: formatDraftNumber(appearance.glyphScale),
      waveAmplitude: formatDraftNumber(appearance.grid.waveAmplitude),
      waveSpeed: formatDraftNumber(appearance.grid.waveSpeed),
      spacingScale: formatDraftNumber(appearance.grid.spacingScale),
    },
    glow: appearance.glow,
    colors: {
      idle: appearance.colors.idle.toUpperCase(),
      active: appearance.colors.active.toUpperCase(),
      review: appearance.colors.review.toUpperCase(),
      error: appearance.colors.error.toUpperCase(),
    },
  }
}

/** Build one appearance section from an untrusted snapshot value (resolved settings from Host). */
export function appearanceFromValue(value: unknown): AppearanceConfig {
  const root = typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : {}
  return normalizeConfig({ appearance: root.appearance }).appearance
}

export function buildAppearance(current: AppearanceConfig, draft: AppearanceDraft): BuiltAppearance {
  const ops: SettingsPathOp[] = []
  const invalid: DraftIssue[] = []

  for (const spec of NUMERIC_FIELDS) {
    const parsed = parseDraftNumber(spec, draft.numbers[spec.key])
    if (parsed === null) {
      invalid.push({
        field: spec.key,
        messageKey: 'config.invalidNumber',
        labelKey: spec.labelKey,
        params: { min: spec.min, max: spec.max },
      })
      continue
    }
    if (parsed !== numberFieldValue(current, spec.key)) {
      ops.push({ op: 'set', path: ['appearance', ...spec.path], value: parsed })
    }
  }

  for (const mode of STAGE_COLOR_MODES) {
    const normalized = normalizeHexColor(draft.colors[mode])
    if (normalized === null) {
      invalid.push({ field: `color:${mode}`, messageKey: 'config.invalidColor', labelKey: `config.color.${mode}` })
      continue
    }
    if (normalized !== current.colors[mode].toUpperCase()) {
      ops.push({ op: 'set', path: ['appearance', 'colors', mode], value: normalized })
    }
  }

  if (draft.glow !== current.glow) {
    ops.push({ op: 'set', path: ['appearance', 'glow'], value: draft.glow })
  }

  let value: AppearanceConfig | null = null
  if (invalid.length === 0) {
    const numbers = {} as Record<NumericFieldKey, number>
    for (const spec of NUMERIC_FIELDS) {
      numbers[spec.key] = parseDraftNumber(spec, draft.numbers[spec.key]) ?? numberFieldValue(current, spec.key)
    }
    value = {
      speedScale: numbers.speedScale,
      densityScale: numbers.densityScale,
      glyphScale: numbers.glyphScale,
      glow: draft.glow,
      colors: {
        idle: normalizeHexColor(draft.colors.idle) ?? current.colors.idle,
        active: normalizeHexColor(draft.colors.active) ?? current.colors.active,
        review: normalizeHexColor(draft.colors.review) ?? current.colors.review,
        error: normalizeHexColor(draft.colors.error) ?? current.colors.error,
      },
      grid: {
        waveAmplitude: numbers.waveAmplitude,
        waveSpeed: numbers.waveSpeed,
        spacingScale: numbers.spacingScale,
      },
    }
  }

  return { ops, invalid, value }
}

/** True when the draft contains edits or invalid input relative to the live configuration. */
export function hasUnsavedEdits(current: AppearanceConfig, draft: AppearanceDraft): boolean {
  const built = buildAppearance(current, draft)
  return built.ops.length > 0 || built.invalid.length > 0
}

/** Settings path of a leaf inside the volatile `appearance` section. */
export function appearanceLeafPath(key: NumericFieldKey | 'glow'): readonly string[] {
  const spec = NUMERIC_FIELDS.find(field => field.key === key)
  return spec === undefined ? ['appearance', 'glow'] : ['appearance', ...spec.path]
}
