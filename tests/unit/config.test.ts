import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CONFIG_LIMITS, DEFAULT_CONFIG, DEFAULT_GRID_TUNING, DEFAULT_STAGE_COLORS, normalizeConfig } from '../../src/shared/config.ts'

test('normalizeConfig fills every default for missing or malformed input', () => {
  assert.deepEqual(normalizeConfig(undefined), DEFAULT_CONFIG)
  assert.deepEqual(normalizeConfig(null), DEFAULT_CONFIG)
  assert.deepEqual(normalizeConfig('nonsense'), DEFAULT_CONFIG)
  assert.deepEqual(normalizeConfig({ appearance: 'bad', motion: [], error: 7 }), DEFAULT_CONFIG)
})

test('normalizeConfig clamps numeric scales into their ranges', () => {
  const high = normalizeConfig({ appearance: { speedScale: 99, densityScale: 5 } })
  assert.equal(high.appearance.speedScale, CONFIG_LIMITS.speedScale.max)
  assert.equal(high.appearance.densityScale, CONFIG_LIMITS.densityScale.max)
  const low = normalizeConfig({ appearance: { speedScale: 0.01, densityScale: -3 } })
  assert.equal(low.appearance.speedScale, CONFIG_LIMITS.speedScale.min)
  assert.equal(low.appearance.densityScale, CONFIG_LIMITS.densityScale.min)
})

test('normalizeConfig keeps valid explicit values and rejects invalid enums', () => {
  const custom = normalizeConfig({
    appearance: { speedScale: 1.2, densityScale: 0.6, glow: 'on' },
    motion: { reducedMotion: 'on', pauseWhenHidden: false, fpsCap: 30 },
    quality: 'low',
    review: { presentation: 'modal' },
    error: { detailsExpanded: true },
  })
  assert.deepEqual(custom, {
    appearance: {
      speedScale: 1.2, densityScale: 0.6, glyphScale: 1, glow: 'on',
      colors: DEFAULT_STAGE_COLORS,
      grid: DEFAULT_GRID_TUNING,
    },
    motion: { reducedMotion: 'on', pauseWhenHidden: false, fpsCap: 30 },
    quality: 'low',
    review: { presentation: 'modal' },
    error: { detailsExpanded: true },
  })
  const bad = normalizeConfig({
    appearance: { glow: 'strobe' }, motion: { fpsCap: 45, reducedMotion: 'always' }, quality: 'ultra',
    review: { presentation: 'fullscreen' }, error: { detailsExpanded: 'yes' },
  })
  assert.equal(bad.appearance.glow, 'auto')
  assert.equal(bad.motion.fpsCap, 60)
  assert.equal(bad.motion.reducedMotion, 'system')
  assert.equal(bad.quality, 'auto')
  assert.equal(bad.review.presentation, 'floating')
  assert.equal(bad.error.detailsExpanded, false)
})

test('invalid numbers fall back to their defaults while valid siblings survive', () => {
  const config = normalizeConfig({ appearance: { speedScale: Number.NaN, densityScale: 0.5 } })
  assert.equal(config.appearance.speedScale, 1.0)
  assert.equal(config.appearance.densityScale, 0.5)
})

test('legacy contentGlyphRatio is ignored: every rain glyph comes from LLM output', () => {
  const config = normalizeConfig({ appearance: { contentGlyphRatio: 0.35 } })
  assert.deepEqual(config, DEFAULT_CONFIG)
  assert.equal('contentGlyphRatio' in config.appearance, false)
})

test('appearance colours, glyph size and grid tuning are normalized with safe fallbacks', () => {
  const config = normalizeConfig({
    appearance: {
      glyphScale: 1.5,
      colors: { idle: ' #ff0000 ', active: '#00abCD', review: 'yellow', error: '#12345' },
      grid: { waveAmplitude: 2, waveSpeed: 0.5, spacingScale: 1.4 },
    },
  })
  assert.equal(config.appearance.glyphScale, 1.5)
  assert.equal(config.appearance.colors.idle, '#FF0000')
  assert.equal(config.appearance.colors.active, '#00ABCD')
  // Non-hex and length-mismatched strings fall back to the built-in primary colour.
  assert.equal(config.appearance.colors.review, DEFAULT_STAGE_COLORS.review)
  assert.equal(config.appearance.colors.error, DEFAULT_STAGE_COLORS.error)
  assert.deepEqual(config.appearance.grid, { waveAmplitude: 2, waveSpeed: 0.5, spacingScale: 1.4 })
})

test('appearance numbers clamp into their documented limits', () => {
  const high = normalizeConfig({
    appearance: { glyphScale: 99, grid: { waveAmplitude: 99, waveSpeed: 99, spacingScale: 99 } },
  })
  assert.equal(high.appearance.glyphScale, CONFIG_LIMITS.glyphScale.max)
  assert.equal(high.appearance.grid.waveAmplitude, CONFIG_LIMITS.waveAmplitude.max)
  assert.equal(high.appearance.grid.waveSpeed, CONFIG_LIMITS.waveSpeed.max)
  assert.equal(high.appearance.grid.spacingScale, CONFIG_LIMITS.spacingScale.max)
  const low = normalizeConfig({
    appearance: { glyphScale: 0.01, grid: { waveAmplitude: -3, waveSpeed: -1, spacingScale: 0 } },
  })
  assert.equal(low.appearance.glyphScale, CONFIG_LIMITS.glyphScale.min)
  assert.equal(low.appearance.grid.waveAmplitude, CONFIG_LIMITS.waveAmplitude.min)
  assert.equal(low.appearance.grid.waveSpeed, CONFIG_LIMITS.waveSpeed.min)
  assert.equal(low.appearance.grid.spacingScale, CONFIG_LIMITS.spacingScale.min)
  const bad = normalizeConfig({
    appearance: { glyphScale: Number.NaN, colors: 'red', grid: { waveAmplitude: Number.POSITIVE_INFINITY, waveSpeed: 'fast', spacingScale: null } },
  })
  assert.equal(bad.appearance.glyphScale, 1)
  assert.deepEqual(bad.appearance.colors, DEFAULT_STAGE_COLORS)
  assert.deepEqual(bad.appearance.grid, DEFAULT_GRID_TUNING)
})

test('normalizeConfig unwraps DSH volatile references (live appearance section)', () => {
  const current = {
    speedScale: 1.2,
    densityScale: 1,
    glyphScale: 1.25,
    glow: 'on',
    colors: { idle: '#aa00ff', active: '#1E90FF', review: '#EAB308', error: '#E0243D' },
    grid: { waveAmplitude: 0.5, waveSpeed: 2, spacingScale: 1 },
  }
  const config = normalizeConfig({ appearance: { get: () => current } })
  assert.equal(config.appearance.glyphScale, 1.25)
  assert.equal(config.appearance.colors.idle, '#AA00FF')
  assert.equal(config.appearance.colors.active, '#1E90FF')
  assert.equal(config.appearance.grid.waveSpeed, 2)
  // A throwing or malformed reference never breaks activation.
  const broken = normalizeConfig({ appearance: { get: () => { throw new Error('stale') } } })
  assert.deepEqual(broken, DEFAULT_CONFIG)
})
