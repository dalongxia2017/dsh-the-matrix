import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  EASE, EASINGS, MODE_RAIN, MOTION, RAIN_MS, THEME_MS, cubicBezier, lineDelayMs, mixRainParams, transitionKey,
} from '../../src/shared/motion.ts'

test('easing curves pin both endpoints and stay monotonic', () => {
  for (const curve of Object.values(EASINGS)) {
    assert.equal(curve(0), 0)
    assert.equal(curve(1), 1)
    let last = 0
    for (let i = 1; i <= 20; i += 1) {
      const value = curve(i / 20)
      assert.ok(value >= last - 1e-9, 'easing must not reverse')
      assert.ok(value >= 0 && value <= 1.0000001)
      last = value
    }
  }
  assert.equal(typeof cubicBezier(...EASE.standard), 'function')
})

test('transition durations cover every ordered mode pair and redirects keep history', () => {
  const modes = ['idle', 'active', 'review', 'error'] as const
  for (const from of modes) for (const to of modes) {
    const key = transitionKey(from, to)
    assert.equal(typeof THEME_MS[key], 'number')
    assert.equal(typeof RAIN_MS[key], 'number')
  }
  assert.equal(THEME_MS['idle>active'], 420)
  assert.equal(THEME_MS['active>idle'], 620)
  assert.equal(THEME_MS['idle>review'], 460)
  assert.equal(THEME_MS['review>idle'], 440)
  assert.equal(THEME_MS['idle>error'], 260)
  assert.equal(THEME_MS['error>idle'], 560)
  assert.equal(THEME_MS['active>review'], 360)
  assert.equal(THEME_MS['review>active'], 360)
  assert.equal(THEME_MS['active>error'], 240)
  assert.equal(THEME_MS['error>active'], 420)
  assert.equal(THEME_MS['review>error'], 260)
  assert.equal(THEME_MS['error>review'], 380)
  assert.equal(RAIN_MS['error>idle'], 700)
  assert.equal(RAIN_MS['active>idle'], 700)
  assert.equal(THEME_MS['idle>idle'], 0)
  for (const mode of modes) {
    assert.equal(THEME_MS[transitionKey(mode, mode)], 0)
    assert.ok(RAIN_MS[transitionKey(mode, mode)] > 0)
  }
})

test('line stagger is capped so long batches never crawl', () => {
  assert.equal(lineDelayMs(0), 0)
  assert.equal(lineDelayMs(2), 80)
  assert.equal(lineDelayMs(30), MOTION.lineStaggerCapMs)
  assert.equal(lineDelayMs(-4), 0)
})

test('each mode owns its rain cadence: idle calm, active brisk, review slower, error fastest', () => {
  assert.deepEqual({ speedMul: MODE_RAIN.idle.speedMul, density: MODE_RAIN.idle.density }, { speedMul: 0.85, density: 0.55 })
  assert.deepEqual({ speedMul: MODE_RAIN.active.speedMul, density: MODE_RAIN.active.density }, { speedMul: 1.15, density: 0.70 })
  assert.ok(MODE_RAIN.active.speedMul > MODE_RAIN.idle.speedMul)
  assert.ok(MODE_RAIN.active.density > MODE_RAIN.idle.density)
  assert.ok(MODE_RAIN.review.speedMul < MODE_RAIN.idle.speedMul && MODE_RAIN.review.density < MODE_RAIN.idle.density)
  assert.ok(MODE_RAIN.error.speedMul > MODE_RAIN.active.speedMul && MODE_RAIN.error.density > MODE_RAIN.active.density)
  assert.ok(MODE_RAIN.error.jitterFraction > 0 && MODE_RAIN.idle.jitterFraction === 0)
  assert.ok(MODE_RAIN.review.trailMin > MODE_RAIN.idle.trailMin && MODE_RAIN.error.trailMax < MODE_RAIN.idle.trailMax)
})

test('rain parameter interpolation returns endpoints verbatim and blends linearly in between', () => {
  const a = MODE_RAIN.idle
  const b = MODE_RAIN.review
  assert.equal(mixRainParams(a, b, 0), a)
  assert.equal(mixRainParams(a, b, 1), b)
  const mid = mixRainParams(a, b, 0.5)
  assert.equal(mid.speedMul, (a.speedMul + b.speedMul) / 2)
  assert.equal(mid.density, (a.density + b.density) / 2)
  assert.equal(mid.jitterFraction, 0)
})
