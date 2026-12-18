import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  DOWNGRADE_FRAME_MS, GOVERNOR_MIN_SAMPLES, GOVERNOR_MIN_SPAN_MS, QualityGovernor, TIER_PROFILES, decideDowngrade,
  nextTierDown, type FrameSample,
} from '../../src/client/engine/quality.ts'

function slowWindow(count: number, frameMs: number, stepMs: number): FrameSample[] {
  return Array.from({ length: count }, (_, i) => ({ time: i * stepMs, frameMs }))
}

test('tier profiles degrade monotonically: DPR, density, glow, far layer, fps cap', () => {
  assert.deepEqual(nextTierDown('high'), 'medium')
  assert.deepEqual(nextTierDown('medium'), 'low')
  assert.equal(nextTierDown('low'), null)
  assert.ok(TIER_PROFILES.high.densityMul > TIER_PROFILES.medium.densityMul)
  assert.ok(TIER_PROFILES.medium.densityMul > TIER_PROFILES.low.densityMul)
  assert.ok(TIER_PROFILES.high.dprCap > TIER_PROFILES.medium.dprCap)
  assert.ok(TIER_PROFILES.medium.dprCap > TIER_PROFILES.low.dprCap)
  assert.equal(TIER_PROFILES.low.glow, false)
  assert.equal(TIER_PROFILES.low.fpsCap, 30)
})

test('decideDowngrade needs enough samples, a long enough span and a sustained slow average', () => {
  const slow = slowWindow(GOVERNOR_MIN_SAMPLES, 30, 100)
  assert.equal(decideDowngrade(slow, slow[slow.length - 1]!.time), true)
  assert.equal(decideDowngrade(slowWindow(GOVERNOR_MIN_SAMPLES - 1, 30, 100), (GOVERNOR_MIN_SAMPLES - 1) * 100), false)
  assert.equal(decideDowngrade(slowWindow(GOVERNOR_MIN_SAMPLES, 30, 50), (GOVERNOR_MIN_SAMPLES - 1) * 50), false, 'span below minimum')
  assert.equal(decideDowngrade(slowWindow(GOVERNOR_MIN_SAMPLES, 16, 100), (GOVERNOR_MIN_SAMPLES - 1) * 100), false, 'healthy frames')
  assert.equal(decideDowngrade(slowWindow(GOVERNOR_MIN_SAMPLES, DOWNGRADE_FRAME_MS, 100), (GOVERNOR_MIN_SAMPLES - 1) * 100), false, 'exactly at threshold is not slow')
})

test('auto governor downgrades one tier on sustained slow frames and never upgrades again', () => {
  const governor = new QualityGovernor('auto')
  assert.equal(governor.current, 'high')
  let tier: string | null = null
  for (let i = 0; i < GOVERNOR_MIN_SAMPLES; i += 1) tier = governor.observe(34, i * 100)
  assert.equal(tier, 'medium')
  assert.equal(governor.current, 'medium')
  assert.equal(governor.observe(16, 5000), null, 'fast frames never upgrade the tier')
  assert.equal(governor.current, 'medium')
  for (let i = 0; i < GOVERNOR_MIN_SAMPLES; i += 1) tier = governor.observe(30, 6000 + i * 90)
  assert.equal(tier, 'low')
  for (let i = 0; i < GOVERNOR_MIN_SAMPLES; i += 1) tier = governor.observe(40, 10000 + i * 90)
  assert.equal(tier, null, 'low is the floor')
  assert.equal(governor.current, 'low')
  assert.ok(GOVERNOR_MIN_SPAN_MS > 0)
})

test('fixed quality tiers never auto-downgrade, and switching quality resets the tier', () => {
  const fixed = new QualityGovernor('low')
  assert.equal(fixed.auto, false)
  assert.equal(fixed.observe(40, 0), null)
  assert.equal(fixed.observe(40, 2000), null)
  assert.equal(fixed.current, 'low')
  const auto = new QualityGovernor('auto')
  assert.equal(auto.setQuality('medium'), 'medium')
  assert.equal(auto.observe(40, 0), null)
  assert.equal(auto.setQuality('auto'), 'high')
  assert.equal(auto.setQuality('auto'), 'high')
  assert.equal(auto.observe(Number.NaN, 10), null)
})
