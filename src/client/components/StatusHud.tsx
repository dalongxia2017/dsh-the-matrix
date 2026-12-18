// Quiet HUD badge: state = colour + shape + text (never colour alone).
import type { MatrixMode } from '../../shared/types.ts'
import type { QualityTier } from '../engine/quality.ts'
import type { Translate } from '../i18n/index.ts'

export interface StatusHudProps {
  readonly mode: MatrixMode
  readonly streaming: boolean
  readonly tier: QualityTier
  readonly reduced: boolean
  readonly t: Translate
}

const SHAPES: Readonly<Record<MatrixMode, readonly string[]>> = {
  idle: ['12 2.5', '20.2 7.25', '20.2 16.75', '12 21.5', '3.8 16.75', '3.8 7.25'],
  active: ['12 2.5', '20.2 7.25', '20.2 16.75', '12 21.5', '3.8 16.75', '3.8 7.25'],
  review: ['12 2', '22 12', '12 22', '2 12'],
  error: ['7.5 2.5', '16.5 2.5', '21.5 7.5', '21.5 16.5', '16.5 21.5', '7.5 21.5', '2.5 16.5', '2.5 7.5'],
}

export function ModeIcon({ mode }: { mode: MatrixMode }) {
  const shape = SHAPES[mode]
  return (
    <svg className="tm-shape" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" focusable="false">
      {mode === 'review'
        ? <polygon points={shape.join(' ')} fill="none" stroke="currentColor" strokeWidth="2" />
        : <polygon points={shape.join(' ')} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" />}
      {mode === 'error' ? <circle cx="12" cy="12" r="2.2" fill="currentColor" /> : null}
      {mode === 'idle' ? <circle cx="12" cy="12" r="1.8" fill="currentColor" /> : null}
    </svg>
  )
}

export function StatusHud({ mode, tier, reduced, t }: StatusHudProps) {
  return (
    <div className="tm-hud" data-tm-hud="" data-mode={mode}>
      <span className="tm-hud-item tm-hud-mode">
        <ModeIcon mode={mode} />
        <span className="tm-hud-label">{t(`hud.${mode}`)}</span>
      </span>
      {reduced
        ? (
          <>
            <span className="tm-hud-sep" aria-hidden="true">/</span>
            <span className="tm-hud-item tm-hud-reduced">{t('hud.reduced')}</span>
          </>
        )
        : null}
      <span className="tm-hud-sep tm-hud-tier-sep" aria-hidden="true">/</span>
      <span className="tm-hud-item tm-hud-tier">{t('hud.quality', { tier: tier.toUpperCase() })}</span>
    </div>
  )
}
