import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_CONFIG, type AppearanceConfig } from '../../src/shared/config.ts'
import {
  ACTIVE_PALETTE,
  ERROR_PALETTE,
  IDLE_PALETTE,
  PALETTES,
  PALETTE_ROLES,
  REVIEW_PALETTE,
  palettesFromColors,
  parseColor,
  recolorPalette,
} from '../../src/shared/palette.ts'
import { LASER_GRID, laserGridFrame, tuneLaserGrid } from '../../src/client/engine/LaserGrid.ts'
import { PALETTE_SWITCH_MS, VisualStateController } from '../../src/client/engine/VisualStateController.ts'
import {
  appearanceFromValue,
  appearanceToDraft,
  buildAppearance,
  formatDraftNumber,
  hasUnsavedEdits,
  normalizeHexColor,
  NUMERIC_FIELDS,
  parseDraftNumber,
  sliderValue,
} from '../../src/client/config/appearanceDraft.ts'
import { mergeLiveConfig, UNAVAILABLE_CONFIG_SNAPSHOT, type ConfigFormSnapshotLike } from '../../src/client/config/configForm.ts'

const DEFAULTS = DEFAULT_CONFIG.appearance

function draftWith(overrides: Partial<AppearanceConfig>): AppearanceConfig {
  return { ...DEFAULTS, ...overrides }
}

test('palettesFromColors keeps the built-in palettes (same objects) for the default colours', () => {
  const palettes = palettesFromColors(DEFAULTS.colors)
  assert.equal(palettes, PALETTES)
  assert.equal(palettes.idle, IDLE_PALETTE)
  assert.equal(palettes.active, ACTIVE_PALETTE)
  assert.equal(palettes.review, REVIEW_PALETTE)
  assert.equal(palettes.error, ERROR_PALETTE)
})

test('recolorPalette re-hues the whole stage around a custom primary while keeping its shape', () => {
  const custom = recolorPalette(IDLE_PALETTE, '#a855f7')
  assert.notEqual(custom, IDLE_PALETTE)
  assert.equal(custom.rainMid, '#A855F7')
  assert.equal(Object.keys(custom).length, PALETTE_ROLES.length)
  // The primary is used verbatim, and the surrounding roles actually move away from green.
  assert.notEqual(custom.rainBright, IDLE_PALETTE.rainBright)
  assert.notEqual(custom.bgB, IDLE_PALETTE.bgB)
  assert.notEqual(custom.hud, IDLE_PALETTE.hud)
  // All derived colours parse, and the custom mid is purple (blue+red above green).
  for (const role of PALETTE_ROLES) {
    assert.doesNotThrow(() => parseColor(custom[role]))
  }
  const labMid = parseColor(custom.rainMid)
  assert.ok(labMid.b > labMid.g && labMid.r > labMid.g, 'custom primary should read as purple')
  // Invalid or default values keep the built-in palette identity.
  assert.equal(recolorPalette(IDLE_PALETTE, 'not-a-colour'), IDLE_PALETTE)
  assert.equal(recolorPalette(IDLE_PALETTE, ' #10b981 '), IDLE_PALETTE)
})

test('palettesFromColors recolours only the modes whose colour changed', () => {
  const palettes = palettesFromColors({ ...DEFAULTS.colors, active: '#FF7A00' })
  assert.equal(palettes.idle, IDLE_PALETTE)
  assert.equal(palettes.review, REVIEW_PALETTE)
  assert.equal(palettes.error, ERROR_PALETTE)
  assert.notEqual(palettes.active, ACTIVE_PALETTE)
  assert.equal(palettes.active.rainMid, '#FF7A00')
  // A fresh object is returned when anything changed.
  assert.notEqual(palettes, PALETTES)
})

test('VisualStateController.setPalettes fades to the edited palette and ignores identical swaps', () => {
  const now = 1_000
  const controller = new VisualStateController('idle')
  assert.equal(controller.setPalettes(PALETTES, now), false)
  assert.equal(controller.snapshot(now + 10).revision, 0)

  const customIdle = recolorPalette(IDLE_PALETTE, '#A855F7')
  const custom = { ...PALETTES, idle: customIdle }
  assert.equal(controller.setPalettes(custom, now), true)
  const during = controller.snapshot(now + 1)
  assert.equal(during.themeActive, true)
  assert.equal(during.theme.from, IDLE_PALETTE)
  assert.equal(during.theme.to, customIdle)
  assert.equal(during.target, 'idle')
  assert.ok(during.revision >= 1)

  const settled = controller.snapshot(now + PALETTE_SWITCH_MS + 1)
  assert.equal(settled.themeActive, false)
  assert.equal(settled.theme.to, customIdle)
  assert.equal(settled.theme.from, customIdle)

  // Switching semantic mode afterwards lands on the custom palette for that mode.
  const later = now + 5_000
  assert.equal(controller.setTarget('active', later), true)
  const target = controller.snapshot(later + 1)
  assert.equal(target.target, 'active')
  assert.equal(target.theme.to, custom.active)
  assert.equal(controller.snapshot(later + 5_000).theme.to, custom.active)
})

test('tuneLaserGrid scales amplitude, speed and spacing independently and clamps bad input', () => {
  assert.deepEqual(tuneLaserGrid({}), LASER_GRID)
  assert.deepEqual(tuneLaserGrid({ waveAmplitude: 1, waveSpeed: 1, spacingScale: 1 }), LASER_GRID)

  const doubled = tuneLaserGrid({ waveAmplitude: 2 })
  assert.ok(Math.abs(doubled.waveXAmp - LASER_GRID.waveXAmp * 2) < 1e-12)
  assert.ok(Math.abs(doubled.waveYAmp - LASER_GRID.waveYAmp * 2) < 1e-12)
  assert.ok(Math.abs(doubled.crossAmp - LASER_GRID.crossAmp * 2) < 1e-12)
  assert.ok(Math.abs(doubled.lens - LASER_GRID.lens * 2) < 1e-12)
  assert.equal(doubled.waveXSpeed, LASER_GRID.waveXSpeed)
  assert.equal(doubled.spacing, LASER_GRID.spacing)
  assert.equal(doubled.focal, LASER_GRID.focal)

  const slow = tuneLaserGrid({ waveSpeed: 0.5, spacingScale: 1.5 })
  assert.ok(Math.abs(slow.waveXSpeed - LASER_GRID.waveXSpeed * 0.5) < 1e-12)
  assert.ok(Math.abs(slow.waveYSpeed - LASER_GRID.waveYSpeed * 0.5) < 1e-12)
  assert.ok(Math.abs(slow.crossSpeed - LASER_GRID.crossSpeed * 0.5) < 1e-12)
  assert.ok(Math.abs(slow.spacing - LASER_GRID.spacing * 1.5) < 1e-12)
  assert.equal(slow.waveXAmp, LASER_GRID.waveXAmp)

  const flat = tuneLaserGrid({ waveAmplitude: 0, waveSpeed: 0 })
  assert.equal(flat.waveXAmp, 0)
  assert.equal(flat.waveYAmp, 0)
  assert.equal(flat.crossAmp, 0)
  assert.equal(flat.lens, 0)
  assert.equal(flat.waveXSpeed, 0)

  const clampedHigh = tuneLaserGrid({ waveAmplitude: 99, waveSpeed: 99, spacingScale: 99 })
  assert.ok(Math.abs(clampedHigh.waveXAmp - LASER_GRID.waveXAmp * 3) < 1e-12)
  assert.ok(Math.abs(clampedHigh.waveXSpeed - LASER_GRID.waveXSpeed * 3) < 1e-12)
  assert.ok(Math.abs(clampedHigh.spacing - LASER_GRID.spacing * 2) < 1e-12)
  const clampedLow = tuneLaserGrid({ waveAmplitude: -2, waveSpeed: -2, spacingScale: 0.01 })
  assert.equal(clampedLow.waveXAmp, 0)
  assert.equal(clampedLow.waveXSpeed, 0)
  assert.ok(Math.abs(clampedLow.spacing - LASER_GRID.spacing * 0.5) < 1e-12)
  assert.deepEqual(tuneLaserGrid({ waveAmplitude: Number.NaN, waveSpeed: Number.POSITIVE_INFINITY, spacingScale: Number.NaN }), LASER_GRID)
})

test('laserGridFrame responds to tuned amplitude/speed/spacing while staying finite', () => {
  const w = 1_280
  const h = 720
  const t = 3.25
  const base = laserGridFrame(w, h, t)
  const stronger = laserGridFrame(w, h, t, tuneLaserGrid({ waveAmplitude: 2 }))
  const calmer = laserGridFrame(w, h, t, tuneLaserGrid({ waveAmplitude: 0 }))
  const wider = laserGridFrame(w, h, t, tuneLaserGrid({ spacingScale: 2 }))
  const same = laserGridFrame(w, h, t, LASER_GRID)
  assert.deepEqual(base, same)
  assert.notDeepEqual(base, stronger)
  assert.notDeepEqual(base, calmer)
  assert.ok(wider.columns < base.columns, 'larger spacing should produce fewer columns')
  for (const frame of [stronger, calmer, wider]) {
    assert.ok(frame.lines.length > 0)
    for (const line of frame.lines) {
      for (const point of line.points) {
        assert.ok(Number.isFinite(point.x) && Number.isFinite(point.y) && Number.isFinite(point.near))
        assert.ok(point.near >= 0 && point.near <= 1)
      }
    }
  }
  // Amplitude 0 flattens every sample to the neutral near value.
  for (const line of calmer.lines) {
    for (const point of line.points) assert.equal(point.near, 0.5)
  }
})

test('appearance draft round-trips defaults with no operations', () => {
  const draft = appearanceToDraft(DEFAULTS)
  assert.deepEqual(draft.numbers, { speedScale: '1', densityScale: '1', glyphScale: '1', waveAmplitude: '1', waveSpeed: '1', spacingScale: '1' })
  assert.equal(draft.glow, 'auto')
  assert.deepEqual(draft.colors, { idle: '#10B981', active: '#1E90FF', review: '#EAB308', error: '#E0243D' })
  const built = buildAppearance(DEFAULTS, draft)
  assert.deepEqual(built.ops, [])
  assert.deepEqual(built.invalid, [])
  assert.deepEqual(built.value, DEFAULTS)
  assert.equal(hasUnsavedEdits(DEFAULTS, draft), false)
})

test('appearance draft emits path-addressed set operations only for changed leaves', () => {
  const draft = appearanceToDraft(DEFAULTS)
  const edited = {
    numbers: { ...draft.numbers, speedScale: '1.25', glyphScale: '1.4', waveAmplitude: '0.5', waveSpeed: '2', spacingScale: '0.8' },
    glow: 'on' as const,
    colors: { ...draft.colors, idle: ' #a855f7 ', active: 'not-hex', review: '#EAB308', error: '#e0243d' },
  }
  const withBadColor = buildAppearance(DEFAULTS, edited)
  assert.equal(withBadColor.value, null)
  // Valid numeric edits are still staged as operations, but the value is withheld until the colour is fixed.
  assert.deepEqual(withBadColor.invalid.map(issue => issue.field), ['color:active'])
  assert.ok(withBadColor.ops.length > 0)
  assert.ok(withBadColor.invalid.every(issue => issue.messageKey.startsWith('config.')))
  assert.equal(hasUnsavedEdits(DEFAULTS, edited), true)

  const valid = { ...edited, colors: { ...edited.colors, active: ' #ff7a00 ' } }
  const built = buildAppearance(DEFAULTS, valid)
  assert.deepEqual(built.invalid, [])
  assert.ok(built.value !== null)
  assert.deepEqual(built.value.colors, { idle: '#A855F7', active: '#FF7A00', review: '#EAB308', error: '#E0243D' })
  assert.equal(built.value.grid.waveAmplitude, 0.5)
  assert.equal(built.value.glow, 'on')
  // Review/default-valued leaves produce no operation; error colour differs only in letter case.
  assert.deepEqual(built.ops, [
    { op: 'set', path: ['appearance', 'speedScale'], value: 1.25 },
    { op: 'set', path: ['appearance', 'glyphScale'], value: 1.4 },
    { op: 'set', path: ['appearance', 'grid', 'waveAmplitude'], value: 0.5 },
    { op: 'set', path: ['appearance', 'grid', 'waveSpeed'], value: 2 },
    { op: 'set', path: ['appearance', 'grid', 'spacingScale'], value: 0.8 },
    { op: 'set', path: ['appearance', 'colors', 'idle'], value: '#A855F7' },
    { op: 'set', path: ['appearance', 'colors', 'active'], value: '#FF7A00' },
    { op: 'set', path: ['appearance', 'glow'], value: 'on' },
  ])
})

test('appearance draft validation rejects empty, non-numeric and out-of-range values', () => {
  const spec = NUMERIC_FIELDS.find(field => field.key === 'glyphScale')
  const density = NUMERIC_FIELDS.find(field => field.key === 'densityScale')
  assert.ok(spec !== undefined && density !== undefined)
  assert.equal(parseDraftNumber(spec, ''), null)
  assert.equal(parseDraftNumber(spec, '   '), null)
  assert.equal(parseDraftNumber(spec, 'big'), null)
  assert.equal(parseDraftNumber(spec, '0.49'), null)
  assert.equal(parseDraftNumber(spec, '2.01'), null)
  assert.equal(parseDraftNumber(spec, '0.5'), 0.5)
  assert.equal(parseDraftNumber(spec, '2'), 2)
  assert.equal(parseDraftNumber(spec, '1.236'), 1.24)
  assert.equal(parseDraftNumber(density, '0.4'), 0.4)
  assert.equal(sliderValue(spec, 'oops'), spec.min)
  assert.equal(sliderValue(spec, '9'), spec.max)
  assert.equal(sliderValue(spec, '1.25'), 1.25)
  assert.equal(formatDraftNumber(1.236), '1.24')
  assert.equal(formatDraftNumber(Number.NaN), '')
  assert.equal(normalizeHexColor('#abC123'), '#ABC123')
  assert.equal(normalizeHexColor('#12345'), null)

  const draft = appearanceToDraft(DEFAULTS)
  const outOfRange = buildAppearance(DEFAULTS, { ...draft, numbers: { ...draft.numbers, densityScale: '0.2', waveSpeed: '' } })
  assert.equal(outOfRange.value, null)
  assert.deepEqual(outOfRange.ops, [])
  assert.deepEqual(outOfRange.invalid.map(issue => issue.field).sort(), ['densityScale', 'waveSpeed'])
  for (const issue of outOfRange.invalid) {
    assert.equal(issue.messageKey, 'config.invalidNumber')
    assert.ok(typeof issue.params?.min === 'number' && typeof issue.params?.max === 'number')
  }

  const badHexEverywhere = buildAppearance(DEFAULTS, { ...draft, colors: { idle: '#12345', active: '', review: 'rgb(0,0,0)', error: '#GGGGGG' } })
  assert.deepEqual(badHexEverywhere.invalid.map(issue => issue.field).sort(), ['color:active', 'color:error', 'color:idle', 'color:review'])
  assert.ok(badHexEverywhere.invalid.every(issue => issue.messageKey === 'config.invalidColor'))
})

test('appearanceFromValue and mergeLiveConfig apply only the live appearance section', () => {
  assert.deepEqual(appearanceFromValue(undefined), DEFAULTS)
  assert.deepEqual(appearanceFromValue('nonsense'), DEFAULTS)
  assert.equal(appearanceFromValue({ appearance: { glyphScale: 1.6 } }).glyphScale, 1.6)
  assert.equal(appearanceFromValue({ appearance: { glyphScale: 99 } }).glyphScale, 2)

  const base = { ...DEFAULT_CONFIG, motion: { ...DEFAULT_CONFIG.motion, reducedMotion: 'on' as const }, quality: 'low' as const }
  assert.equal(mergeLiveConfig(base, UNAVAILABLE_CONFIG_SNAPSHOT), base)

  const loading: ConfigFormSnapshotLike<unknown> = { ...UNAVAILABLE_CONFIG_SNAPSHOT, status: 'loading' }
  assert.equal(mergeLiveConfig(base, loading), base)

  const ready: ConfigFormSnapshotLike<unknown> = {
    status: 'ready',
    value: {
      appearance: {
        speedScale: 1.2,
        densityScale: 0.75,
        glyphScale: 1.5,
        glow: 'off',
        colors: { idle: '#a855f7', active: '#1E90FF', review: '#EAB308', error: '#E0243D' },
        grid: { waveAmplitude: 0.5, waveSpeed: 1.5, spacingScale: 1.2 },
      },
    },
    base: undefined,
    user: undefined,
    revision: 4,
    writable: true,
  }
  const merged = mergeLiveConfig(base, ready)
  assert.equal(merged.appearance.speedScale, 1.2)
  assert.equal(merged.appearance.densityScale, 0.75)
  assert.equal(merged.appearance.glyphScale, 1.5)
  assert.equal(merged.appearance.glow, 'off')
  assert.equal(merged.appearance.colors.idle, '#A855F7')
  assert.deepEqual(merged.appearance.grid, { waveAmplitude: 0.5, waveSpeed: 1.5, spacingScale: 1.2 })
  // Ordinary sections still come from the activation snapshot.
  assert.equal(merged.motion.reducedMotion, 'on')
  assert.equal(merged.quality, 'low')

  const malformed: ConfigFormSnapshotLike<unknown> = { ...ready, value: { appearance: 'bad' } }
  assert.deepEqual(mergeLiveConfig(base, malformed).appearance, DEFAULTS)
  const noAppearance: ConfigFormSnapshotLike<unknown> = { ...ready, value: { other: true } }
  assert.equal(mergeLiveConfig(base, noAppearance), base)
  assert.equal(mergeLiveConfig(base, { ...ready, value: [1, 2, 3] }), base)
})

test('draft helpers accept every documented numeric field', () => {
  assert.equal(NUMERIC_FIELDS.length, 6)
  for (const spec of NUMERIC_FIELDS) {
    assert.ok(spec.max >= spec.min)
    assert.ok(spec.step > 0)
    assert.deepEqual(spec.path.length, spec.key === 'waveAmplitude' || spec.key === 'waveSpeed' || spec.key === 'spacingScale' ? 2 : 1)
    assert.equal(parseDraftNumber(spec, String(spec.min)), spec.min)
    assert.equal(parseDraftNumber(spec, String(spec.max)), spec.max)
    assert.equal(parseDraftNumber(spec, String(spec.min - 0.01)), null)
    assert.equal(parseDraftNumber(spec, String(spec.max + 0.01)), null)
  }
  assert.ok(draftWith({ glyphScale: 1.5 }).glyphScale === 1.5)
})
