// Quality tiers and the auto-downgrade governor.
//   high   : DPR ≤ 2, base density, glow, far layer, jitter/tear effects
//   medium : DPR ≤ 1.5, density ×0.8, far layer off, glow off
//   low    : DPR = 1, density ×0.5, glow/jitter/tear off, 30 fps cap
// Auto mode downgrades one tier when the rolling average frame time stays above 22 ms
// (sustained below ~45 fps) and never upgrades again within the same session.
import type { QualitySetting } from '../../shared/config.ts'

export type QualityTier = 'high' | 'medium' | 'low'

export interface TierProfile {
  /** Device pixel ratio cap for the rain canvas. */
  readonly dprCap: number
  /** Multiplier on active column targets. */
  readonly densityMul: number
  /** Bake glow behind head glyphs. */
  readonly glow: boolean
  /** Keep the far (slower, dimmer) layer. */
  readonly farLayer: boolean
  /** Allow error-mode column jitter. */
  readonly jitter: boolean
  /** Allow error-mode tearing shifts. */
  readonly tear: boolean
  /** Additional frame cap for this tier (null = only the configured cap applies). */
  readonly fpsCap: number | null
}

export const TIER_PROFILES: Readonly<Record<QualityTier, TierProfile>> = {
  high: { dprCap: 2, densityMul: 1, glow: true, farLayer: true, jitter: true, tear: true, fpsCap: null },
  medium: { dprCap: 1.5, densityMul: 0.8, glow: false, farLayer: false, jitter: true, tear: true, fpsCap: null },
  low: { dprCap: 1, densityMul: 0.5, glow: false, farLayer: false, jitter: false, tear: false, fpsCap: 30 },
}

export const DOWNGRADE_FRAME_MS = 22
export const GOVERNOR_WINDOW_MS = 2000
export const GOVERNOR_MIN_SPAN_MS = 1500
export const GOVERNOR_MIN_SAMPLES = 20

export function nextTierDown(tier: QualityTier): QualityTier | null {
  if (tier === 'high') return 'medium'
  if (tier === 'medium') return 'low'
  return null
}

export interface FrameSample {
  readonly time: number
  readonly frameMs: number
}

/** True when the samples inside the rolling window show a sustained slow average. */
export function decideDowngrade(samples: readonly FrameSample[], now: number): boolean {
  let count = 0
  let sum = 0
  let oldest = now
  for (const sample of samples) {
    if (now - sample.time > GOVERNOR_WINDOW_MS) continue
    count += 1
    sum += sample.frameMs
    if (sample.time < oldest) oldest = sample.time
  }
  if (count < GOVERNOR_MIN_SAMPLES) return false
  if (now - oldest < GOVERNOR_MIN_SPAN_MS) return false
  return sum / count > DOWNGRADE_FRAME_MS
}

export class QualityGovernor {
  private quality: QualitySetting
  private tier: QualityTier
  private samples: FrameSample[] = []

  constructor(quality: QualitySetting) {
    this.quality = quality
    this.tier = quality === 'auto' ? 'high' : quality
  }

  get current(): QualityTier {
    return this.tier
  }

  get auto(): boolean {
    return this.quality === 'auto'
  }

  /** Apply a configured quality. Fixed tiers pin the tier; switching to auto restarts at high. */
  setQuality(quality: QualitySetting): QualityTier {
    if (quality === this.quality) return this.tier
    this.quality = quality
    this.samples = []
    this.tier = quality === 'auto' ? 'high' : quality
    return this.tier
  }

  /** Feed one rendered frame duration. Returns a newly downgraded tier, or null. */
  observe(frameMs: number, now: number): QualityTier | null {
    if (this.quality !== 'auto' || this.tier === 'low') return null
    if (!(frameMs > 0) || !Number.isFinite(frameMs)) return null
    this.samples.push({ time: now, frameMs })
    while (this.samples.length > 0 && now - (this.samples[0]?.time ?? now) > GOVERNOR_WINDOW_MS) this.samples.shift()
    if (!decideDowngrade(this.samples, now)) return null
    const next = nextTierDown(this.tier)
    this.samples = []
    if (next === null) return null
    this.tier = next
    return next
  }
}
