// Host entry implementation: Config schema + projection registration.
import z from '@deepseek-ai/schemastery'
import { normalizeConfig } from '../shared/config.ts'
import { registerMatrixProjection, type ProjectionHostContext } from './matrixBridge.ts'

export const name = 'dsh-the-matrix'

/** The projection service is the only hard dependency: without it the plugin cannot observe approvals. */
export const inject = ['sessionProjections']

/**
 * Plugin configuration (DSH Config). Fields accept any JSON value on purpose:
 * `normalizeConfig` applies defaults, type fallback and range clamping, so an
 * invalid value never rejects the whole plugin — it falls back to its documented default.
 * The whole `appearance` object is volatile: DSH exposes it on the plugin's configuration page
 * and commits edits into the running plugin without a restart. The other sections stay ordinary.
 */
export const Config = z.object({
  appearance: z.object({
    speedScale: z.any().default(1.0).description('Rain speed multiplier, 0.5–1.5 (default 1.0).'),
    densityScale: z.any().default(1.0).description('Rain density multiplier, 0.4–1.0 (default 1.0).'),
    glyphScale: z.any().default(1.0).description('Rain glyph size multiplier, 0.5–2.0 (default 1.0).'),
    glow: z.any().default('auto').description('Glow: "auto" (follows quality tier) | "on" | "off".'),
    colors: z.object({
      idle: z.any().default('#10B981').description('Idle / reply finished primary colour (#RRGGBB).'),
      active: z.any().default('#1E90FF').description('Thinking / generating primary colour (#RRGGBB).'),
      review: z.any().default('#EAB308').description('Waiting for review primary colour (#RRGGBB).'),
      error: z.any().default('#E0243D').description('Terminal error primary colour (#RRGGBB).'),
    }).description('Primary colour of each semantic stage; the companion palette roles derive from it.'),
    grid: z.object({
      waveAmplitude: z.any().default(1.0).description('Laser grid wobble amplitude multiplier, 0.0–3.0 (default 1.0).'),
      waveSpeed: z.any().default(1.0).description('Laser grid flow speed multiplier, 0.0–3.0 (default 1.0).'),
      spacingScale: z.any().default(1.0).description('Laser grid lattice spacing multiplier, 0.5–2.0 (default 1.0).'),
    }).description('Background laser grid wobble, flow speed and lattice spacing.'),
  }).volatile().description('Live appearance of the rain stage: speed, density, glyph size, glow, colours and laser grid.'),
  motion: z.object({
    reducedMotion: z.any().default('system').description('Reduced motion: "system" | "on" | "off".'),
    pauseWhenHidden: z.any().default(true).description('Pause the rain loop while the page is hidden or off-screen.'),
    fpsCap: z.any().default(60).description('Frame cap: 30 | 60.'),
  }).description('Motion and animation preferences.'),
  quality: z.any().default('auto').description('Quality tier: "auto" | "high" | "medium" | "low".'),
  review: z.object({
    presentation: z.any().default('floating').description('Review panel presentation: "floating" | "modal".'),
  }).description('Review panel behaviour.'),
  error: z.object({
    detailsExpanded: z.any().default(false).description('Expand technical error details by default.'),
  }).description('Error card behaviour.'),
}).description('The Matrix rain view — appearance is adjustable on the plugin configuration page; mode priority and review semantics keep their meaning.')

interface SettingsChildContext {
  readonly settings?: { configure(presentation: { auto?: boolean }, owner?: unknown): () => void }
  effect(execute: () => (() => void) | void, label?: string): unknown
}

interface MatrixHostContext extends ProjectionHostContext {
  readonly fiber?: unknown
  inject?(deps: readonly string[], callback: (child: SettingsChildContext) => void): unknown
}

/** Cordis entry point. */
export function apply(ctx: unknown, config: unknown): void {
  const host = ctx as MatrixHostContext
  // Optional child: when DSH serves plugin configuration pages we disable the auto-generated one,
  // because the client half registers a purpose-built page with live preview. The plugin still runs without it.
  if (typeof host.inject === 'function') {
    host.inject(['settings'], (child) => {
      const settings = child.settings
      if (settings === undefined) return
      child.effect(() => {
        try {
          return settings.configure({ auto: false }, host.fiber)
        } catch {
          // A host that already holds a policy for this fiber must not break the rain view.
          return () => undefined
        }
      }, 'the-matrix: configuration page policy')
    })
  }
  // Volatile references are read through their current snapshot; this becomes the projection's initial config.
  const resolved = normalizeConfig(config)
  registerMatrixProjection(host, resolved)
}
