// Readable reading lane: the stable, selectable DOM surface where the conversation lives.
// Rows subscribe to their own chat node through the host `useChat` hook, so streamed deltas only
// re-render the row that changed. Committed rows never replay their entrance animation.
import { memo, useEffect, useRef, type ReactNode } from 'react'
import { MOTION } from '../../shared/motion.ts'
import {
  assistantStatus, assistantText, isVisibleNode, retryInfo, userText,
} from '../../shared/selectors.ts'
import type { TranscriptEntry } from '../../shared/types.ts'
import type { Translate } from '../i18n/index.ts'
import type { UseChatHook } from '../hooks/useMatrixModel.ts'

export type RowDelay = number | 'static'

export interface TranscriptLaneProps {
  readonly entries: readonly TranscriptEntry[]
  readonly useChat: UseChatHook
  readonly t: Translate
  readonly stagger: ReadonlyMap<string, RowDelay>
  readonly streaming: boolean
  readonly empty: ReactNode
}

const DECODE_STEP_MS = 14
const DECODE_CHUNK_LIMIT = 160
const NEAR_BOTTOM_PX = 96

interface Segment {
  readonly id: number
  readonly text: string
  readonly animate: boolean
}

/**
 * Incremental decoder: only newly appended text is split into staggered characters; text that was
 * already on screen stays untouched, so re-renders never replay the effect. A rewrite (rare, e.g.
 * a host that replaces a block) falls back to a plain static span.
 */
function DecodedText({ text, live }: { text: string; live: boolean }) {
  const stateRef = useRef<{ text: string; segments: readonly Segment[]; nextId: number }>({
    text: '',
    segments: [],
    nextId: 1,
  })
  const state = stateRef.current
  if (text !== state.text) {
    if (!text.startsWith(state.text)) {
      stateRef.current = {
        text,
        segments: text === '' ? [] : [{ id: state.nextId, text, animate: false }],
        nextId: state.nextId + 1,
      }
    } else {
      const delta = text.slice(state.text.length)
      if (delta !== '') {
        const animate = state.segments.length > 0 || live
        stateRef.current = {
          text,
          segments: [...state.segments, { id: state.nextId, text: delta, animate }],
          nextId: state.nextId + 1,
        }
      } else {
        stateRef.current = { text, segments: state.segments, nextId: state.nextId }
      }
    }
  }
  const segments = stateRef.current.segments
  return (
    <>
      {segments.map(segment => {
        if (!segment.animate || segment.text.length > DECODE_CHUNK_LIMIT) {
          return <span key={segment.id}>{segment.text}</span>
        }
        const chars = Array.from(segment.text)
        return (
          <span key={segment.id} className="tm-decode-seg">
            {chars.map((ch, index) => (
              <span
                key={index}
                className="tm-decode-char"
                style={{ animationDelay: `${Math.min(index * DECODE_STEP_MS, MOTION.decodeLineCapMs)}ms` }}
              >{ch}</span>
            ))}
          </span>
        )
      })}
    </>
  )
}

interface RowProps {
  readonly nodeKey: string
  readonly useChat: UseChatHook
  readonly t: Translate
  readonly delay: RowDelay
}

function rowClass(base: string, delay: RowDelay): string {
  return delay === 'static' ? base : `${base} tm-row-enter`
}

function rowStyle(delay: RowDelay): { animationDelay: string } | undefined {
  return typeof delay === 'number' && delay > 0 ? { animationDelay: `${delay}ms` } : undefined
}

const AssistantRow = memo(function AssistantRow({ nodeKey, useChat, t, delay }: RowProps) {
  const node = useChat(snapshot => snapshot.nodes?.get(nodeKey))
  if (node === undefined || !isVisibleNode(node)) return null
  const status = assistantStatus(node)
  const text = assistantText(node)
  if (text === '' && status !== 'running') return null
  const live = status === 'running'
  return (
    <article className={rowClass('tm-row tm-row-assistant', delay)} style={rowStyle(delay)} data-tm-row="assistant">
      <div className="tm-row-tag">
        <span className="tm-row-glyph" aria-hidden="true">◆</span>
        <span>{t('row.assistant')}</span>
        {live ? <span className="tm-caret" aria-hidden="true" /> : null}
      </div>
      {text === ''
        ? <p className="tm-row-waiting">{t('row.waiting')}</p>
        : (
          <div className="tm-row-text">
            <DecodedText text={text} live={live} />
          </div>
        )}
    </article>
  )
})

const UserRow = memo(function UserRow({ nodeKey, useChat, t, delay }: RowProps) {
  const node = useChat(snapshot => snapshot.nodes?.get(nodeKey))
  if (node === undefined || !isVisibleNode(node)) return null
  const text = userText(node)
  if (text === '') return null
  return (
    <article className={rowClass('tm-row tm-row-user', delay)} style={rowStyle(delay)} data-tm-row="user">
      <div className="tm-row-tag">
        <span className="tm-row-glyph" aria-hidden="true">▸</span>
        <span>{node.kind === 'steering' ? t('row.steering') : t('row.user')}</span>
      </div>
      <div className="tm-row-text tm-row-user-text">{text}</div>
    </article>
  )
})

const RetryRow = memo(function RetryRow({ nodeKey, useChat, t }: Omit<RowProps, 'delay'>) {
  const node = useChat(snapshot => snapshot.nodes?.get(nodeKey))
  if (node === undefined || !isVisibleNode(node)) return null
  const info = retryInfo(node)
  if (info === undefined) return null
  const current = info.current ?? info.attempts
  const label = current !== undefined ? t('retry.label', { n: current }) : t('retry.labelGeneric')
  return (
    <div className="tm-row tm-row-retry" role="status">
      <span className="tm-retry-dot" aria-hidden="true" />
      <span className="tm-retry-label">{label}</span>
      <span className="tm-retry-note">{t('retry.note')}</span>
    </div>
  )
})

export function TranscriptLane({ entries, useChat, t, stagger, streaming, empty }: TranscriptLaneProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const innerRef = useRef<HTMLDivElement | null>(null)
  const nearBottomRef = useRef(true)
  const firstScrollRef = useRef(true)

  useEffect(() => {
    const el = scrollRef.current
    if (el === null) return
    if (firstScrollRef.current || nearBottomRef.current) {
      el.scrollTop = el.scrollHeight
      firstScrollRef.current = false
    }
  }, [entries, streaming])

  // Content grows after layout (fonts, streaming characters, late rows). Stay pinned to the
  // bottom while the reader is already near it; never yank the lane while they read history.
  useEffect(() => {
    const lane = scrollRef.current
    const inner = innerRef.current
    if (lane === null || inner === null || typeof ResizeObserver !== 'function') return undefined
    const observer = new ResizeObserver(() => {
      if (nearBottomRef.current) lane.scrollTop = lane.scrollHeight
    })
    observer.observe(inner)
    return () => observer.disconnect()
  }, [])

  const onScroll = (): void => {
    const el = scrollRef.current
    if (el === null) return
    nearBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX
  }

  return (
    <div className="tm-lane-wrap">
      <div className="tm-lane" ref={scrollRef} onScroll={onScroll} data-tm-lane="">
        <div className="tm-lane-inner" ref={innerRef}>
          {entries.length === 0
            ? empty
            : entries.map(entry => {
              if (entry.kind === 'assistant') {
                return (
                  <AssistantRow key={entry.key} nodeKey={entry.key} useChat={useChat} t={t} delay={stagger.get(entry.key) ?? 'static'} />
                )
              }
              if (entry.kind === 'user') {
                return <UserRow key={entry.key} nodeKey={entry.key} useChat={useChat} t={t} delay={stagger.get(entry.key) ?? 'static'} />
              }
              return <RetryRow key={entry.key} nodeKey={entry.key} useChat={useChat} t={t} />
            })}
        </div>
      </div>
      <div className="tm-lane-top" aria-hidden="true" />
      <div className="tm-lane-fade" aria-hidden="true" />
    </div>
  )
}
