// Read-only completion overlay. It presents the final visible assistant text inside the stage,
// in the same in-plugin overlay family as ReviewPanel, without touching host state or transcript.
import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent } from 'react'
import type { CompletionResult } from '../../shared/completion.ts'
import { MOTION } from '../../shared/motion.ts'
import type { Translate } from '../i18n/index.ts'

type CopyState = 'idle' | 'copied' | 'failed'

export interface CompletionPanelProps {
  /** True only while the latest answer is completed, the stage is idle and the user has not dismissed it. */
  readonly open: boolean
  /** Latest derived completion candidate; retained internally during the exit animation. */
  readonly completion?: CompletionResult
  readonly t: Translate
  readonly onDismiss: () => void
}

export interface CompletionReopenProps {
  readonly t: Translate
  readonly onReopen: () => void
}

function CompletionSigil() {
  return (
    <svg viewBox="0 0 52 52" width="48" height="48" aria-hidden="true" focusable="false">
      <path d="M26 3.5 45 14.5v23L26 48.5 7 37.5v-23Z" fill="none" stroke="currentColor" strokeWidth="1.2" opacity="0.55" />
      <path d="M26 10.5 39.5 18.4v15.2L26 41.5 12.5 33.6V18.4Z" fill="currentColor" fillOpacity="0.08" stroke="currentColor" strokeWidth="1.1" />
      <path d="m18.7 26.4 5.2 5.2 10-11.2" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function CopyGlyph({ state }: { readonly state: CopyState }) {
  if (state === 'copied') {
    return (
      <svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true" focusable="false">
        <path d="m4.5 10.5 3.5 3.5 7.5-8" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    )
  }
  if (state === 'failed') {
    return (
      <svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true" focusable="false">
        <circle cx="10" cy="10" r="7" fill="none" stroke="currentColor" strokeWidth="1.6" />
        <path d="M10 6v4.8M10 13.7v.2" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true" focusable="false">
      <rect x="7" y="7" width="9" height="10" rx="2" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path d="M13 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  )
}

function DismissGlyph() {
  return (
    <svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true" focusable="false">
      <path d="m5 7.5 5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function ReopenGlyph() {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
      <path d="M4.5 11.5 11.5 4.5M6 4.5h5.5V10" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function CompletionPanel({ open, completion, t, onDismiss }: CompletionPanelProps) {
  const active = open && completion !== undefined
  const [mounted, setMounted] = useState<boolean>(active)
  const lastResultRef = useRef<CompletionResult | undefined>(completion)
  if (active) lastResultRef.current = completion
  const shown = active ? completion : lastResultRef.current

  useEffect(() => {
    if (active) {
      setMounted(true)
      return undefined
    }
    if (!mounted) return undefined
    const timer = window.setTimeout(() => setMounted(false), MOTION.completionExitMs)
    return () => window.clearTimeout(timer)
  }, [active, mounted])

  const [copyState, setCopyState] = useState<CopyState>('idle')
  const copyTimerRef = useRef<number | undefined>(undefined)
  const shownId = shown?.id

  useEffect(() => {
    setCopyState('idle')
    if (copyTimerRef.current !== undefined) {
      window.clearTimeout(copyTimerRef.current)
      copyTimerRef.current = undefined
    }
  }, [active, shownId])

  useEffect(() => () => {
    if (copyTimerRef.current !== undefined) {
      window.clearTimeout(copyTimerRef.current)
      copyTimerRef.current = undefined
    }
  }, [])

  useEffect(() => {
    if (!active) return undefined
    const onEscape = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      onDismiss()
    }
    window.addEventListener('keydown', onEscape, true)
    return () => window.removeEventListener('keydown', onEscape, true)
  }, [active, onDismiss])

  if (!mounted && !active) return null
  if (shown === undefined) return null
  const closing = !active

  const finishCopy = (next: CopyState): void => {
    setCopyState(next)
    if (copyTimerRef.current !== undefined) window.clearTimeout(copyTimerRef.current)
    copyTimerRef.current = window.setTimeout(() => {
      copyTimerRef.current = undefined
      setCopyState('idle')
    }, MOTION.completionCopyFlashMs)
  }

  const onCopy = (): void => {
    let write: Promise<void> | undefined
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard !== undefined && typeof navigator.clipboard.writeText === 'function') {
        write = navigator.clipboard.writeText(shown.text)
      }
    } catch {
      write = undefined
    }
    if (write === undefined) {
      finishCopy('failed')
      return
    }
    void write.then(() => finishCopy('copied'), () => finishCopy('failed'))
  }

  const onKeyDown = (event: ReactKeyboardEvent<HTMLElement>): void => {
    if (event.key !== 'Escape') return
    event.stopPropagation()
    onDismiss()
  }

  const copyLabel = copyState === 'copied'
    ? t('completion.copied')
    : copyState === 'failed' ? t('completion.copyFailed') : t('completion.copy')

  return (
    <div className={`tm-completion-layer${closing ? ' tm-completion-layer-leave' : ''}`} data-tm-completion-layer="">
      <div className="tm-completion-backdrop" aria-hidden="true" onClick={onDismiss} data-tm-completion-backdrop="" />
      <section
        className={`tm-completion ${closing ? 'tm-completion-leave' : 'tm-completion-enter'}`}
        role="dialog"
        aria-labelledby="tm-completion-title"
        data-tm-completion=""
        onKeyDown={onKeyDown}
      >
        <header className="tm-completion-head">
          <span className="tm-completion-sigil" aria-hidden="true"><CompletionSigil /></span>
          <div className="tm-completion-heading">
            <span className="tm-completion-kicker">{t('completion.kicker')}</span>
            <h2 className="tm-completion-title" id="tm-completion-title">{t('completion.title')}</h2>
          </div>
        </header>
        <div className="tm-completion-body" tabIndex={0} role="region" aria-label={t('completion.resultLabel')} data-tm-completion-body="">
          <div className="tm-completion-text">{shown.text}</div>
        </div>
        <footer className="tm-completion-foot">
          <span className="tm-completion-spark" aria-hidden="true" />
          <div className="tm-completion-actions">
            <button
              type="button"
              className={`tm-completion-action${copyState === 'failed' ? ' tm-completion-action-failed' : ''}`}
              onClick={onCopy}
              aria-live="polite"
            >
              <CopyGlyph state={copyState} />
              <span>{copyLabel}</span>
            </button>
            <button type="button" className="tm-completion-action tm-completion-action-primary" onClick={onDismiss}>
              <DismissGlyph />
              <span>{t('completion.dismiss')}</span>
            </button>
          </div>
        </footer>
      </section>
    </div>
  )
}

// A quiet stage-resident affordance shown only after the live result was dismissed. It is not
// an auto-popup: nothing reopens until the user explicitly activates this button.
export function CompletionReopen({ t, onReopen }: CompletionReopenProps) {
  return (
    <button
      type="button"
      className="tm-completion-reopen"
      onClick={onReopen}
      title={t('completion.reopen')}
      aria-haspopup="dialog"
      data-tm-completion-reopen=""
    >
      <span className="tm-completion-reopen-sigil" aria-hidden="true"><CompletionSigil /></span>
      <span className="tm-completion-reopen-label">{t('completion.reopen')}</span>
      <span className="tm-completion-reopen-arrow" aria-hidden="true"><ReopenGlyph /></span>
    </button>
  )
}
