// Prominent error card. Shows only host-judged terminal failures, keeps the host message
// verbatim, and never invents a cause or a retry action the host has not provided.
import { useEffect, useRef, useState } from 'react'
import { MOTION } from '../../shared/motion.ts'
import type { ErrorIncident, RetryInfo } from '../../shared/types.ts'
import type { Translate } from '../i18n/index.ts'

export interface ErrorBannerProps {
  readonly incident: ErrorIncident
  readonly retry?: RetryInfo
  readonly detailsExpanded: boolean
  readonly t: Translate
  readonly onDismiss: () => void
  /** Rendered only when the host actually wires a retry action. The plugin never fakes one. */
  readonly onRetry?: () => void
}

type CopyState = 'idle' | 'copied' | 'failed'

/** Copyable technical detail: the incident as stable, structured JSON (no hidden reasoning or secrets). */
export function formatErrorDetails(incident: ErrorIncident): string {
  const ordered: Record<string, unknown> = {
    id: incident.id,
    source: incident.source,
    title: incident.title,
    code: incident.code ?? null,
    turn: incident.turn ?? null,
    step: incident.step ?? null,
    seq: incident.seq ?? null,
    time: incident.time ?? null,
    message: incident.message,
  }
  return JSON.stringify(ordered, null, 2)
}

function formatTime(time: number | undefined): string | undefined {
  if (time === undefined || !Number.isFinite(time)) return undefined
  try {
    return new Date(time).toLocaleTimeString()
  } catch {
    return new Date(time).toISOString()
  }
}

function OctagonIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">
      <polygon
        points="7.5 2.5 16.5 2.5 21.5 7.5 21.5 16.5 16.5 21.5 7.5 21.5 2.5 16.5 2.5 7.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="12" r="2.2" fill="currentColor" />
    </svg>
  )
}

export function ErrorBanner({ incident, retry, detailsExpanded, t, onDismiss, onRetry }: ErrorBannerProps) {
  const [copyState, setCopyState] = useState<CopyState>('idle')
  const [leaving, setLeaving] = useState(false)
  const detailsRef = useRef<HTMLDetailsElement>(null)
  const leaveTimerRef = useRef<number | null>(null)

  // `open` is only the initial presentation; the user stays free to toggle the disclosure.
  useEffect(() => {
    if (detailsRef.current !== null) detailsRef.current.open = detailsExpanded
    // Re-apply only when the incident or the configured default changes.
  }, [incident.id, detailsExpanded])

  useEffect(() => {
    if (copyState === 'idle') return undefined
    const timer = window.setTimeout(() => setCopyState('idle'), 2000)
    return () => window.clearTimeout(timer)
  }, [copyState])

  useEffect(() => () => {
    if (leaveTimerRef.current !== null) window.clearTimeout(leaveTimerRef.current)
  }, [])

  // Play the short exit animation first, then let the parent drop the incident. A single click
  // schedules one dismissal; repeated clicks while leaving are ignored.
  const onDismissClick = (): void => {
    if (leaving) return
    setLeaving(true)
    leaveTimerRef.current = window.setTimeout(() => {
      leaveTimerRef.current = null
      onDismiss()
    }, MOTION.cardExitMs)
  }

  const title = incident.source === 'session-open'
    ? t('error.sessionOpenTitle')
    : (incident.title !== undefined && incident.title.trim() !== '' ? incident.title : t('error.title'))
  const message = incident.message.trim() !== '' ? incident.message : t('error.fallbackMessage')
  const metaParts: string[] = []
  if (incident.turn !== undefined || incident.step !== undefined) {
    metaParts.push(t('error.meta', { turn: incident.turn ?? '–', step: incident.step ?? '–' }))
  }
  const timeText = formatTime(incident.time)
  if (timeText !== undefined) metaParts.push(t('error.time', { time: timeText }))

  const copyLabel = copyState === 'copied'
    ? t('error.copied')
    : copyState === 'failed' ? t('error.copyFailed') : t('error.copy')

  const onCopy = (): void => {
    const text = formatErrorDetails(incident)
    try {
      const clipboard = typeof navigator !== 'undefined' ? navigator.clipboard : undefined
      if (clipboard === undefined || typeof clipboard.writeText !== 'function') {
        setCopyState('failed')
        return
      }
      clipboard.writeText(text).then(
        () => setCopyState('copied'),
        () => setCopyState('failed'),
      )
    } catch {
      setCopyState('failed')
    }
  }

  return (
    <aside className={`tm-error${leaving ? ' tm-error-leave' : ''}`} role="alert" aria-atomic="true" data-tm-error="">
      <div className="tm-error-bar" aria-hidden="true" />
      <div className="tm-error-main">
        <header className="tm-error-head">
          <span className="tm-error-icon" aria-hidden="true"><OctagonIcon /></span>
          <h2 className="tm-error-title">{title}</h2>
          {incident.code !== undefined && incident.code !== ''
            ? <code className="tm-error-code">{incident.code}</code>
            : null}
        </header>
        <p className="tm-error-message">{message}</p>
        {metaParts.length > 0 ? <p className="tm-error-meta">{metaParts.join(' · ')}</p> : null}
        {retry !== undefined && retry.inFlight
          ? <p className="tm-error-retry">{t('error.retryNote')}</p>
          : null}
        <div className="tm-error-actions">
          <button type="button" className="tm-btn" onClick={onCopy}>{copyLabel}</button>
          {onRetry !== undefined
            ? <button type="button" className="tm-btn tm-btn-primary" onClick={onRetry}>{t('error.retry')}</button>
            : null}
          <button type="button" className="tm-btn" onClick={onDismissClick} disabled={leaving}>{t('error.dismiss')}</button>
          <span className="tm-sr" aria-live="polite">{copyState === 'idle' ? '' : copyLabel}</span>
        </div>
        <p className="tm-error-hint">{t('error.dismissHint')}</p>
        <details className="tm-error-details" ref={detailsRef}>
          <summary>{t('error.details')}</summary>
          <pre className="tm-error-pre" tabIndex={0} aria-label={t('error.detailsHeading')}>{formatErrorDetails(incident)}</pre>
        </details>
      </div>
    </aside>
  )
}
