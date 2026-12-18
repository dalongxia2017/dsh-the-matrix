// Read-only mirror of pending native review interactions (tool approvals and user questions,
// including plan confirmation). It NEVER submits, approves, rejects or answers anything: the only
// action is navigating to the host's own Chat view where the real controls live.
import { useEffect, useRef, useState } from 'react'
import { MOTION } from '../../shared/motion.ts'
import type { ReviewItem, UserQuestionItemView } from '../../shared/types.ts'
import { goToHostChat } from '../hostNav.ts'
import type { Translate } from '../i18n/index.ts'

export type ReviewPresentation = 'floating' | 'modal'

export interface ReviewPanelProps {
  readonly open: boolean
  readonly items: readonly ReviewItem[]
  readonly presentation: ReviewPresentation
  readonly t: Translate
}

function DiamondIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
      <polygon points="12 2 22 12 12 22 2 12" fill="none" stroke="currentColor" strokeWidth="2" />
    </svg>
  )
}

function QuestionBlock({ question, t }: { question: UserQuestionItemView; t: Translate }) {
  return (
    <li className="tm-review-question">
      <div className="tm-review-qhead">
        {question.header !== undefined && question.header !== ''
          ? <span className="tm-review-qheader">{question.header}</span>
          : null}
        {question.multiSelect === true
          ? <span className="tm-review-qtag">{t('review.multiSelect')}</span>
          : null}
      </div>
      <p className="tm-review-qtext">{question.question}</p>
      {question.detail !== undefined && question.detail !== ''
        ? (
          <div className="tm-review-detail">
            <div className="tm-review-detail-label">{t('review.planDetail')}</div>
            <pre className="tm-plan-detail" tabIndex={0}>{question.detail}</pre>
          </div>
        )
        : null}
      {question.options !== undefined && question.options.length > 0
        ? (
          <ul className="tm-options">
            {question.options.map((option, index) => (
              <li key={index} className="tm-option">
                <span className="tm-option-label">{option.label}</span>
                {option.description !== undefined && option.description !== ''
                  ? <span className="tm-option-desc">{option.description}</span>
                  : null}
              </li>
            ))}
          </ul>
        )
        : null}
    </li>
  )
}

function ReviewItemView({ item, t }: { item: ReviewItem; t: Translate }) {
  if (item.kind === 'approval') {
    const title = item.toolName === 'tool' || item.toolName === ''
      ? t('review.approvalGeneric')
      : t('review.approvalTitle', { name: item.toolName })
    return (
      <li className="tm-review-item" data-tm-review-kind="approval">
        <span className="tm-review-badge">{t('review.kindApproval')}</span>
        <h3 className="tm-review-item-title">{title}</h3>
        {item.reason !== undefined && item.reason !== ''
          ? <p className="tm-review-reason">{item.reason}</p>
          : null}
      </li>
    )
  }
  return (
    <li className="tm-review-item" data-tm-review-kind="question">
      <span className="tm-review-badge">{t('review.kindQuestion')}</span>
      {item.state === 'continued'
        ? <span className="tm-review-note">{t('review.continued')}</span>
        : null}
      {item.questions.length === 0
        ? <p className="tm-review-reason">{t('review.questionEmpty')}</p>
        : (
          <ul className="tm-review-questions">
            {item.questions.map((question, index) => (
              <QuestionBlock key={question.id !== '' ? question.id : String(index)} question={question} t={t} />
            ))}
          </ul>
        )}
    </li>
  )
}

export function ReviewPanel({ open, items, presentation, t }: ReviewPanelProps) {
  const [mounted, setMounted] = useState<boolean>(open)
  const lastItemsRef = useRef<readonly ReviewItem[]>(items)
  if (items.length > 0) lastItemsRef.current = items

  useEffect(() => {
    if (open) {
      setMounted(true)
      return undefined
    }
    if (!mounted) return undefined
    const timer = window.setTimeout(() => setMounted(false), MOTION.panelExitMs)
    return () => window.clearTimeout(timer)
  }, [open, mounted])

  const panelRef = useRef<HTMLElement | null>(null)
  const [jumpFailed, setJumpFailed] = useState(false)

  useEffect(() => {
    if (open) setJumpFailed(false)
  }, [open])

  // Floating presentation stays passive (no focus grab). Modal presentation moves focus into the
  // dialog, keeps Tab inside it and restores focus on close. Host DOM outside this view is untouched.
  useEffect(() => {
    if (!open || presentation !== 'modal') return undefined
    const panel = panelRef.current
    if (panel === null) return undefined
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    panel.focus({ preventScroll: true })
    const focusable = (): HTMLElement[] =>
      Array.from(panel.querySelectorAll<HTMLElement>('button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'))
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Tab') return
      const nodes = focusable()
      const first = nodes[0]
      const last = nodes[nodes.length - 1]
      if (first === undefined || last === undefined) {
        event.preventDefault()
        return
      }
      const active = document.activeElement
      if (event.shiftKey) {
        if (active === first || active === panel || active === null || !panel.contains(active)) {
          event.preventDefault()
          last.focus()
        }
      } else if (active === last) {
        event.preventDefault()
        first.focus()
      }
    }
    const onFocusIn = (event: FocusEvent): void => {
      if (event.target instanceof Node && !panel.contains(event.target)) panel.focus({ preventScroll: true })
    }
    document.addEventListener('keydown', onKeyDown, true)
    document.addEventListener('focusin', onFocusIn)
    return () => {
      document.removeEventListener('keydown', onKeyDown, true)
      document.removeEventListener('focusin', onFocusIn)
      if (previous !== null && previous.isConnected) previous.focus({ preventScroll: true })
    }
  }, [open, presentation])

  if (!mounted && !open) return null
  const shown = items.length > 0 ? items : lastItemsRef.current
  if (shown.length === 0) return null
  const closing = !open
  const modal = presentation === 'modal'
  const onGo = (): void => {
    const ok = goToHostChat(panelRef.current)
    if (!ok) setJumpFailed(true)
  }

  return (
    <div className={`tm-review-layer${modal ? ' tm-review-modal' : ''}`} data-tm-review-layer="">
      {modal ? <div className="tm-review-backdrop" aria-hidden="true" /> : null}
      <section
        ref={panelRef}
        className={`tm-panel ${closing ? 'tm-panel-leave' : 'tm-panel-enter'}`}
        role="dialog"
        aria-modal={modal ? true : undefined}
        aria-label={t('review.title')}
        tabIndex={modal ? -1 : undefined}
        data-tm-panel=""
      >
        <header className="tm-panel-head">
          <span className="tm-panel-icon" aria-hidden="true"><DiamondIcon /></span>
          <h2 className="tm-panel-title">{t('review.title')}</h2>
          <span className="tm-panel-count">{t('review.count', { n: shown.length })}</span>
        </header>
        <div className="tm-panel-body">
          <ul className="tm-review-list">
            {shown.map(item => <ReviewItemView key={item.id} item={item} t={t} />)}
          </ul>
        </div>
        <footer className="tm-panel-foot">
          <p className="tm-panel-note">{t('review.readonly')}</p>
          {jumpFailed
            ? <p className="tm-panel-warn" role="status">{t('review.goUnavailable')}</p>
            : null}
          <button type="button" className="tm-btn tm-btn-primary" onClick={onGo}>{t('review.go')}</button>
        </footer>
      </section>
    </div>
  )
}
