// Pure view-model derivation over chat node snapshots.
// Everything here is synchronous and side-effect free so it can be unit-tested without a browser.
import type {
  ErrorIncident, RawChatNode, RawNodeLookup, RetryInfo, TranscriptEntry,
} from './types.ts'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function asNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined
}

/** Hidden process nodes never leak into the rain or the reading lane. */
export function isVisibleNode(node: RawChatNode | undefined): boolean {
  if (node === undefined) return false
  return node.visibility === undefined || node.visibility === 'visible'
}

function nodeData(node: RawChatNode): Record<string, unknown> | undefined {
  return isRecord(node.data) ? node.data : undefined
}

/** Assistant text blocks only — hidden reasoning, tool calls and attachments are never read. */
export function assistantText(node: RawChatNode): string {
  const data = nodeData(node)
  const blocks = data !== undefined && Array.isArray(data.blocks) ? data.blocks : []
  let out = ''
  for (const block of blocks) {
    if (isRecord(block) && block.kind === 'text' && typeof block.text === 'string') out += block.text
  }
  return out
}

/** User-authored text blocks. Non-text attachments become a neutral placeholder glyph. */
export function userText(node: RawChatNode): string {
  const data = nodeData(node)
  const content = data !== undefined && Array.isArray(data.content) ? data.content : []
  const parts: string[] = []
  for (const block of content) {
    if (typeof block === 'string') {
      parts.push(block)
      continue
    }
    if (!isRecord(block)) continue
    if (typeof block.text === 'string' && (block.type === 'text' || block.type === undefined)) {
      parts.push(block.text)
      continue
    }
    if (block.type === 'image' || block.kind === 'image') parts.push('▣')
  }
  return parts.join('\n')
}

/** Displayable text of a node (already filtered for visibility). */
export function nodeText(node: RawChatNode | undefined): string {
  if (node === undefined || !isVisibleNode(node)) return ''
  if (node.kind === 'assistant-step') return assistantText(node)
  if (node.kind === 'user' || node.kind === 'steering') return userText(node)
  return ''
}

/** Assistant step status: running → streaming, settled/interrupted → done. */
export function assistantStatus(node: RawChatNode): 'running' | 'settled' | 'interrupted' | undefined {
  if (node.kind !== 'assistant-step') return undefined
  const status = nodeData(node)?.status
  return status === 'running' || status === 'settled' || status === 'interrupted' ? status : undefined
}

/** Transient automatic retry info of a `model-retry` node, only while a retry is in flight. */
export function retryInfo(node: RawChatNode): RetryInfo | undefined {
  if (node.kind !== 'model-retry') return undefined
  const data = nodeData(node)
  if (data === undefined) return undefined
  const inFlight = data.inFlight === true
  if (!inFlight) return undefined
  const rawAttempts = data.attempts
  const attempts = typeof rawAttempts === 'number' ? rawAttempts
    : Array.isArray(rawAttempts) ? rawAttempts.length : undefined
  return {
    inFlight: true,
    ...(attempts !== undefined ? { attempts } : {}),
    ...(asNumber(data.current) !== undefined ? { current: data.current as number } : {}),
  }
}

function entryKind(node: RawChatNode): TranscriptEntry['kind'] | undefined {
  if (!isVisibleNode(node)) return undefined
  // An assistant step is listed as soon as it is visible — even while its text is still empty —
  // so the row is already subscribed when streaming deltas arrive.
  if (node.kind === 'assistant-step') return 'assistant'
  if ((node.kind === 'user' || node.kind === 'steering') && userText(node) !== '') return 'user'
  if (node.kind === 'model-retry' && retryInfo(node) !== undefined) return 'retry'
  return undefined
}

/** Ordered visible transcript rows: assistant output, user prompts and in-flight retry pills. */
export function selectEntries(order: readonly string[], getNode: RawNodeLookup): TranscriptEntry[] {
  const entries: TranscriptEntry[] = []
  for (const key of order) {
    const node = getNode(key)
    if (node === undefined) continue
    const kind = entryKind(node)
    if (kind !== undefined) entries.push({ key, kind })
  }
  return entries
}

/** True while any visible assistant step is still running. */
export function isStreaming(order: readonly string[], getNode: RawNodeLookup): boolean {
  for (const key of order) {
    const node = getNode(key)
    if (node === undefined || !isVisibleNode(node)) continue
    if (node.kind === 'assistant-step' && assistantStatus(node) === 'running') return true
  }
  return false
}

export interface ErrorScan {
  /** Active terminal incident (turn-level failure not superseded, or session open failure). */
  readonly activeError?: ErrorIncident
  /** Automatic retry currently in flight — shown locally, never turns the stage red. */
  readonly retry?: RetryInfo
  /** Whether any turn-error node exists in the visible transcript (active or superseded). */
  readonly hasTurnError: boolean
}

/**
 * Scan chat nodes for terminal failures.
 *
 * A `turn-error` node is a host-judged terminal failure of a turn. It stops being
 * active when a later visible node shows that the failure was superseded: a new
 * turn (`user` / `steering`), a model retry being arranged (`model-retry`), or a
 * running/settled assistant step of a later attempt. Errors never expire on a timer.
 */
export function scanErrors(order: readonly string[], getNode: RawNodeLookup, openError?: unknown): ErrorScan {
  let errorIndex = -1
  let errorNode: RawChatNode | undefined
  let retry: RetryInfo | undefined
  let retryIndex = -1
  for (let i = 0; i < order.length; i += 1) {
    const key = order[i]
    if (key === undefined) continue
    const node = getNode(key)
    if (node === undefined || !isVisibleNode(node)) continue
    if (node.kind === 'turn-error') {
      errorIndex = i
      errorNode = node
      continue
    }
    if (node.kind === 'model-retry') {
      const info = retryInfo(node)
      retryIndex = i
      retry = info
    }
  }
  const hasTurnError = errorNode !== undefined
  let activeError: ErrorIncident | undefined
  if (errorNode !== undefined) {
    let superseded = false
    for (let i = errorIndex + 1; i < order.length; i += 1) {
      const key = order[i]
      if (key === undefined) continue
      const node = getNode(key)
      if (node === undefined || !isVisibleNode(node)) continue
      if (node.kind === 'model-retry' || node.kind === 'assistant-step' || node.kind === 'user' || node.kind === 'steering') {
        superseded = true
        break
      }
    }
    if (!superseded) {
      const data = nodeData(errorNode) ?? {}
      const turn = asNumber(data.turn)
      const step = asNumber(data.step)
      const seq = asNumber(data.seq) ?? asNumber(errorNode.anchorSeq)
      const code = asString(data.code)
      const time = asNumber(data.time)
      const message = typeof data.message === 'string' ? data.message : ''
      activeError = {
        id: `turn:${turn ?? '?'}:${step ?? '?'}:${seq ?? errorIndex}`,
        source: 'turn',
        message,
        ...(turn !== undefined ? { turn } : {}),
        ...(step !== undefined ? { step } : {}),
        ...(seq !== undefined ? { seq } : {}),
        ...(code !== undefined ? { code } : {}),
        ...(time !== undefined ? { time } : {}),
      }
    }
  } else if (openError !== undefined && openError !== null) {
    let message = ''
    let code: string | undefined
    if (typeof openError === 'string') message = openError
    else if (isRecord(openError)) {
      if (typeof openError.message === 'string') message = openError.message
      else if (isRecord(openError.error) && typeof openError.error.message === 'string') message = openError.error.message
      if (isRecord(openError.error)) code = asString(openError.error.code)
      if (code === undefined) code = asString(openError.code)
    }
    activeError = {
      id: 'session-open',
      source: 'session-open',
      message,
      ...(code !== undefined ? { code } : {}),
    }
  }
  // A retry only counts while it is the latest retry node; stale retry nodes before a newer error are ignored.
  const activeRetry = retry !== undefined && retryIndex >= 0 ? retry : undefined
  return {
    ...(activeError !== undefined ? { activeError } : {}),
    ...(activeRetry !== undefined ? { retry: activeRetry } : {}),
    hasTurnError,
  }
}
