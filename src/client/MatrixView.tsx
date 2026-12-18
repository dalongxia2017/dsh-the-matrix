// TheMatrix conversation view. A full-stage rain background that sits behind the host composer:
// the previous transcript is deliberately not rendered here, so the resting state shows only the
// rain. The read-only review panel and the error card still appear when the host reports a pending
// interaction or a terminal failure. All state is derived from host hooks / projections; this
// component only orchestrates and never mutates host state.
import { useEffect, useRef, useState } from 'react'
import { describeActivity, type ActivityToolResult } from '../shared/activity.ts'
import { createCompletionLedger, deriveCompletionVisibility } from '../shared/completion.ts'
import { MOTION } from '../shared/motion.ts'
import { rainTextDelta, collectRainSources } from '../shared/rainSources.ts'
import { deriveMode } from '../shared/state.ts'
import { RAIN_STREAMS, type MatrixMode, type RainStream } from '../shared/types.ts'
import type { ConfigFormLike } from './config/configForm.ts'
import { ActivityFx } from './components/ActivityFx.tsx'
import { ActivityStatus } from './components/ActivityStatus.tsx'
import { CompletionPanel, CompletionReopen } from './components/CompletionPanel.tsx'
import { ErrorBanner } from './components/ErrorBanner.tsx'
import { RainStage } from './components/RainStage.tsx'
import { ReviewPanel } from './components/ReviewPanel.tsx'
import { RainDriver } from './engine/RainDriver.ts'
import { useMatrixModel, type UseChatHook, type UseProjectionHook, type UseSessionHook } from './hooks/useMatrixModel.ts'
import { useLiveConfig } from './hooks/useLiveConfig.ts'
import { useReducedMotion } from './hooks/useReducedMotion.ts'
import type { Translate } from './i18n/index.ts'

export interface MatrixViewProps {
  readonly sessionId?: string
  readonly useChat?: UseChatHook
  readonly useSession?: UseSessionHook
  readonly useProjection?: UseProjectionHook
  /** Shared DSH configuration form for this plugin; when present its live appearance overrides the activation snapshot. */
  readonly configForm?: ConfigFormLike<Record<string, unknown>> | null
  readonly t: Translate
}

interface TextFeedState {
  session: string | undefined
  primed: boolean
  readonly texts: Map<string, string>
}

interface RainLedger {
  /** Characters already fed that have not fallen off the bottom yet. */
  readonly remaining: Record<RainStream, string>
  /** Last seen text of every rain source, so a remount only feeds what is new. */
  readonly texts: ReadonlyMap<string, string>
}

// Module-level and memory-only: it survives the view being unmounted (switching to another
// tab or session and back) within this page load, so characters that already fell are never
// rained again and unfinished rain resumes where it stopped. A page reload starts afresh.
const rainLedgers = new Map<string, RainLedger>()
const MAX_RAIN_LEDGERS = 8

// The latest completed result per session, including whether it was dismissed. Like the rain
// ledger it is memory-only and survives view/session switches within this page load, so coming
// back to a session restores the same final text (open dialog, or just its reopen trigger).
const completionLedger = createCompletionLedger()

function ledgerKey(sessionId: string | undefined): string {
  return sessionId ?? 'none'
}

function loadRainLedger(key: string): RainLedger | undefined {
  const ledger = rainLedgers.get(key)
  if (ledger === undefined) return undefined
  rainLedgers.delete(key)
  rainLedgers.set(key, ledger)
  return ledger
}

function saveRainLedger(key: string, remaining: Readonly<Record<RainStream, string>>, texts: ReadonlyMap<string, string>): void {
  rainLedgers.delete(key)
  rainLedgers.set(key, { remaining: { ...remaining }, texts: new Map(texts) })
  while (rainLedgers.size > MAX_RAIN_LEDGERS) {
    const oldest = rainLedgers.keys().next().value
    if (oldest === undefined) break
    rainLedgers.delete(oldest)
  }
}

export function MatrixView(props: MatrixViewProps) {
  const { t, sessionId } = props
  const model = useMatrixModel({ useChat: props.useChat, useSession: props.useSession, useProjection: props.useProjection })
  // Studio/CLI edits and reloads arrive over the projection wire; GUI edits arrive through the shared config form.
  const config = useLiveConfig(model.config, props.configForm ?? null)
  const { streaming, reviewItems, getNode, activity } = model

  const rootRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const driverRef = useRef<RainDriver | null>(null)
  const [flashKey, setFlashKey] = useState(0)
  const [dismissedErrorId, setDismissedErrorId] = useState<string | null>(null)
  const [liveCompletion, setLiveCompletion] = useState<typeof model.completion>(undefined)
  const [dismissedCompletionId, setDismissedCompletionId] = useState<string | null>(null)
  const [announce, setAnnounce] = useState('')
  const feedRef = useRef<TextFeedState>({ session: undefined, primed: false, texts: new Map() })
  const [toolFlash, setToolFlash] = useState<ActivityToolResult | null>(null)
  const toolFlashRef = useRef<{
    session: string | undefined
    latestId: string | undefined
    primed: boolean
    timer: number | undefined
  }>({ session: undefined, latestId: undefined, primed: false, timer: undefined })

  const reduced = useReducedMotion(config.motion.reducedMotion)
  const activeError = model.error !== undefined && model.error.id !== dismissedErrorId ? model.error : undefined
  const mode: MatrixMode = deriveMode({
    hasPendingReviews: reviewItems.length > 0,
    hasActiveError: activeError !== undefined,
    // Only real assistant work (thinking, generating, tools, retrying, processing) turns the stage blue.
    isActive: activity.kind !== 'idle',
  })
  const presentation = describeActivity(activity, toolFlash ?? undefined, t)
  const showActivity = (mode === 'idle' || mode === 'active') && presentation !== undefined
  const completionView = deriveCompletionVisibility({
    mode,
    current: model.completion,
    live: liveCompletion,
    dismissedId: dismissedCompletionId,
  })
  const completionOpen = completionView.open

  // Latest values for the driver constructor without re-creating the driver on every change.
  const latestRef = useRef({ config, mode })
  latestRef.current = { config, mode }

  // Creating the driver is keyed on the session: switching sessions disposes the old stage
  // (queue, pulses, palette transition) and starts clean from the restored state.
  useEffect(() => {
    const canvas = canvasRef.current
    if (canvas === null) return undefined
    const driver = new RainDriver({
      canvas,
      config: latestRef.current.config,
      initialMode: latestRef.current.mode,
    })
    driver.attachRoot(rootRef.current)
    driverRef.current = driver
    prevModeRef.current = latestRef.current.mode
    driver.start()
    return () => {
      const feed = feedRef.current
      if (feed.session === sessionId) {
        // Hand the unfinished rain over to the next mount of this session: only what has
        // not fallen yet is kept, so already-fallen characters never rain a second time.
        saveRainLedger(ledgerKey(sessionId), driver.remainingStreams(), feed.texts)
        feed.primed = false
      }
      driverRef.current = null
      driver.dispose()
    }
  }, [sessionId])

  const prevModeRef = useRef<MatrixMode | null>(null)

  useEffect(() => {
    const driver = driverRef.current
    if (driver !== null) driver.setConfig(config)
  }, [config])

  useEffect(() => {
    const driver = driverRef.current
    const previous = prevModeRef.current
    if (driver !== null) driver.setMode(mode)
    if (mode === 'error' && previous !== null && previous !== 'error') setFlashKey(k => k + 1)
    prevModeRef.current = mode
  }, [mode, sessionId])

  const prevReviewIdsRef = useRef<readonly string[] | null>(null)
  const reviewSessionRef = useRef<string | undefined>(undefined)
  useEffect(() => {
    const ids = reviewItems.map(item => item.id)
    const prev = prevReviewIdsRef.current
    prevReviewIdsRef.current = ids
    if (prev === null || reviewSessionRef.current !== sessionId) {
      reviewSessionRef.current = sessionId
      return
    }
    let added = 0
    for (const id of ids) if (!prev.includes(id)) added += 1
    if (added > 0) setAnnounce(t('a11y.reviewAdded', { n: added }))
  }, [reviewItems, sessionId, t])

  useEffect(() => {
    setDismissedErrorId(null)
    setDismissedCompletionId(null)
    setAnnounce('')
    prevReviewIdsRef.current = null
  }, [sessionId])

  // A completion overlay belongs to a reply that finishes while this view is showing. The first
  // render of a session records its baseline and restores only a matching snapshot captured from
  // a previous live completion, so historical answers never pop up on a fresh page load, but
  // switching to another view/session and back brings the same final result (or its trigger)
  // back. A new reply replaces the snapshot and clears the dismissal automatically.
  const completionTrackRef = useRef<{
    session: string | undefined
    primed: boolean
    seenId: string | undefined
  }>({ session: undefined, primed: false, seenId: undefined })
  useEffect(() => {
    const current = model.completion
    const slot = completionTrackRef.current
    if (!slot.primed || slot.session !== sessionId) {
      slot.primed = true
      slot.session = sessionId
      slot.seenId = current?.id
      const saved = completionLedger.load(sessionId)
      if (saved !== undefined && current?.id === saved.result.id) {
        setLiveCompletion(saved.result)
        setDismissedCompletionId(saved.dismissed ? saved.result.id : null)
      } else {
        setLiveCompletion(undefined)
        setDismissedCompletionId(null)
      }
      return
    }
    if (slot.seenId === current?.id) return
    slot.seenId = current?.id
    if (current === undefined) {
      // A new turn (or a retry) supersedes the previous result: drop it instead of restoring
      // stale text the next time this session is shown.
      completionLedger.clear(sessionId)
      setLiveCompletion(undefined)
      setDismissedCompletionId(null)
      return
    }
    completionLedger.save(sessionId, { result: current, dismissed: false })
    setDismissedCompletionId(null)
    setLiveCompletion(current)
  }, [model.completion, sessionId])

  // A reply that stalls on a review or ends in an error is not a successful completion: never
  // surface it later if the user dismisses the error and the stage returns to idle.
  useEffect(() => {
    if (mode !== 'review' && mode !== 'error') return
    setDismissedCompletionId(model.completion?.id ?? null)
    if (liveCompletion !== undefined) {
      completionLedger.save(sessionId, { result: liveCompletion, dismissed: true })
    }
  }, [mode, model.completion?.id, liveCompletion, sessionId])

  useEffect(() => {
    if (!completionOpen) return
    setAnnounce(t('completion.announce'))
  }, [completionOpen, liveCompletion?.id, t])

  // A finished tool call gets a short "tool finished / failed" pill. The first render of a
  // session only records the baseline, so historical tool results never flash on mount.
  useEffect(() => {
    const slot = toolFlashRef.current
    const latest = activity.latestToolResult
    const latestId = latest?.id
    const clearTimer = (): void => {
      if (slot.timer !== undefined) {
        window.clearTimeout(slot.timer)
        slot.timer = undefined
      }
    }
    if (!slot.primed || slot.session !== sessionId) {
      slot.primed = true
      slot.session = sessionId
      slot.latestId = latestId
      clearTimer()
      setToolFlash(null)
      return
    }
    if (latestId === slot.latestId) return
    slot.latestId = latestId
    clearTimer()
    if (latest === undefined) {
      setToolFlash(null)
      return
    }
    setToolFlash(latest)
    slot.timer = window.setTimeout(() => {
      slot.timer = undefined
      setToolFlash(null)
    }, MOTION.toolFlashMs)
  }, [activity.latestToolResult, sessionId])

  useEffect(() => {
    if (mode === 'idle' || mode === 'active') return
    const slot = toolFlashRef.current
    if (slot.timer !== undefined) {
      window.clearTimeout(slot.timer)
      slot.timer = undefined
    }
    setToolFlash(null)
  }, [mode])

  useEffect(() => () => {
    const slot = toolFlashRef.current
    if (slot.timer !== undefined) {
      window.clearTimeout(slot.timer)
      slot.timer = undefined
    }
  }, [])

  // Publish the rendered error-card height so the review panel can sit below it without overlap.
  // The card wraps long host messages, so a fixed offset would be wrong.
  useEffect(() => {
    const root = rootRef.current
    if (root === null) return undefined
    const card = root.querySelector<HTMLElement>('[data-tm-error]')
    if (card === null) {
      root.style.removeProperty('--tm-error-height')
      return undefined
    }
    const publish = (): void => {
      root.style.setProperty('--tm-error-height', `${Math.ceil(card.getBoundingClientRect().height)}px`)
    }
    publish()
    if (typeof ResizeObserver !== 'function') return undefined
    const observer = new ResizeObserver(publish)
    observer.observe(card)
    return () => observer.disconnect()
  }, [activeError?.id])

  // Model-authored text is the only content of the rain, split into streams: the visible
  // answer keeps the stage palette, reasoning is violet and tool-call name + arguments are
  // amber. The first time a session is shown, every visible source already in it is seeded
  // straight into its stream buffer (no pulses, no historical row replay); a session with no
  // text yet seeds nothing and the canvas stays blank. Returning to a session resumes only
  // the characters that have not fallen yet, so each one rains exactly once. Fresh output
  // is streamed in deltas; a rewritten block is fed whole and a shrinking one is ignored.
  useEffect(() => {
    const driver = driverRef.current
    const feed = feedRef.current
    if (feed.session !== sessionId) {
      feed.session = sessionId
      feed.texts.clear()
      feed.primed = false
    }
    const sources = collectRainSources(model.order, getNode, streaming, model.session.running === true)
    if (!feed.primed) {
      feed.primed = true
      if (driver === null) return
      const ledger = loadRainLedger(ledgerKey(sessionId))
      if (ledger === undefined) {
        for (const source of sources) {
          feed.texts.set(source.id, source.text)
          driver.seedText(source.text, source.stream)
        }
        return
      }
      // Returning to a session whose rain is already in progress (or finished): restore the
      // recorded source texts and resume with the characters that have not fallen yet.
      // Fall through so sources added while the view was away are still picked up.
      for (const [id, text] of ledger.texts) feed.texts.set(id, text)
      for (const stream of RAIN_STREAMS) {
        const remaining = ledger.remaining[stream]
        if (remaining !== '') driver.seedText(remaining, stream)
      }
    }
    if (driver === null) return
    for (const source of sources) {
      const previous = feed.texts.get(source.id)
      if (previous === undefined) {
        feed.texts.set(source.id, source.text)
        if (source.live) driver.emitText(source.text, source.stream)
        else driver.seedText(source.text, source.stream)
        continue
      }
      if (source.text === previous) continue
      feed.texts.set(source.id, source.text)
      const delta = rainTextDelta(previous, source.text)
      if (delta !== null) driver.emitText(delta, source.stream)
    }
  }, [model.order, getNode, streaming, sessionId, model.session.running, model.chat])

  return (
    <div
      ref={rootRef}
      className={`tm-root tm-mode-${mode}${reduced ? ' tm-reduced' : ''}`}
      data-tm-root=""
      data-tm-mode={mode}
      data-tm-reduced={reduced ? 'true' : 'false'}
      data-tm-activity={activity.kind}
      data-conversation-composer-overlay=""
    >
      {showActivity ? <ActivityFx phase={presentation?.kind} /> : null}
      <RainStage canvasRef={canvasRef} flashKey={flashKey} />
      {showActivity ? <ActivityStatus presentation={presentation} /> : null}
      {activeError !== undefined
        ? (
          <ErrorBanner
            key={activeError.id}
            incident={activeError}
            retry={model.retry}
            detailsExpanded={config.error.detailsExpanded}
            t={t}
            onDismiss={() => setDismissedErrorId(activeError.id)}
          />
        )
        : null}
      {completionView.reopenable
        ? (
          <CompletionReopen
            t={t}
            onReopen={() => {
              setDismissedCompletionId(null)
              if (liveCompletion !== undefined) {
                completionLedger.save(sessionId, { result: liveCompletion, dismissed: false })
              }
            }}
          />
        )
        : null}
      <CompletionPanel
        key={sessionId ?? 'none'}
        open={completionOpen}
        completion={liveCompletion}
        t={t}
        onDismiss={() => {
          if (liveCompletion !== undefined) {
            setDismissedCompletionId(liveCompletion.id)
            completionLedger.save(sessionId, { result: liveCompletion, dismissed: true })
          }
          setAnnounce('')
        }}
      />
      <ReviewPanel open={reviewItems.length > 0} items={reviewItems} presentation={config.review.presentation} t={t} />
      <div className="tm-sr" aria-live="polite" aria-atomic="true">{announce}</div>
    </div>
  )
}
