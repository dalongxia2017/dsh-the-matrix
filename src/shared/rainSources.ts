// Pure extraction of the three rain streams from chat nodes.
//
// The visible answer stream keeps using `assistantText`; reasoning blocks and tool-call
// invocation text (tool name + raw argument JSON exposed by the host) are added streams.
// Tool results, images, user messages and attachments never enter the rain. Everything here
// is synchronous and side-effect free so it can be unit-tested without a browser.
import { assistantStatus, assistantText, isVisibleNode } from './selectors.ts'
import type { RainStream, RawChatNode, RawNodeLookup } from './types.ts'

export interface RainSource {
  readonly id: string
  readonly stream: RainStream
  readonly text: string
  /** Text arriving for a live source is paced through the streaming queue. */
  readonly live: boolean
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function nodeData(node: RawChatNode): Record<string, unknown> | undefined {
  return isRecord(node.data) ? node.data : undefined
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

/** Visible reasoning blocks of one assistant step; plain text blocks are excluded. */
export function assistantReasoningText(node: RawChatNode): string {
  const data = nodeData(node)
  const blocks = data !== undefined && Array.isArray(data.blocks) ? data.blocks : []
  let out = ''
  for (const block of blocks) {
    if (isRecord(block) && block.kind === 'reasoning' && typeof block.text === 'string') out += block.text
  }
  return out
}

/**
 * Invocation text of one tool-call node: the model-authored tool name plus raw arguments.
 * `preparing` exposes only the name; `start` and `tool-result.call` expose `argsRaw`.
 * Nested `subCalls` are walked in order (root first). Results' `content`/`error` are never read.
 */
export function toolCallText(node: RawChatNode): string {
  if (node.kind !== 'tool-call') return ''
  const data = nodeData(node)
  const root = data !== undefined ? data.root : undefined
  if (root === undefined || root === null) return ''
  const parts: string[] = []
  const seen = new Set<object>()
  const stack: unknown[] = [root]
  while (stack.length > 0) {
    const current = stack.pop()
    if (!isRecord(current)) continue
    if (seen.has(current)) continue
    seen.add(current)
    let entry = ''
    if (current.phase === 'preparing' || current.phase === 'start') {
      entry = asString(current.name) + asString(current.argsRaw)
    } else if (current.kind === 'tool-result') {
      const call = isRecord(current.call) ? current.call : undefined
      const callName = call !== undefined ? asString(call.name) : ''
      const name = callName !== '' ? callName : asString(current.name)
      entry = name + (call !== undefined ? asString(call.argsRaw) : '')
    }
    if (entry !== '') parts.push(entry)
    const children = Array.isArray(current.subCalls) ? current.subCalls : []
    for (let i = children.length - 1; i >= 0; i -= 1) stack.push(children[i])
  }
  return parts.join('\n')
}

function toolCallLive(node: RawChatNode): boolean {
  if (node.kind !== 'tool-call') return false
  const data = nodeData(node)
  const root = data !== undefined ? data.root : undefined
  return isRecord(root) && (root.phase === 'preparing' || root.phase === 'start')
}

export function rainSourceId(nodeKey: string, stream: RainStream): string {
  return `${stream}:${nodeKey}`
}

/**
 * Ordered, non-empty rain sources of the visible session nodes. Assistant steps contribute
 * their answer and reasoning text; dedicated tool-call nodes contribute tool invocation text.
 * Assistant-block tool-call entries are skipped because the dedicated node owns streamed args.
 */
export function collectRainSources(
  order: readonly string[],
  getNode: RawNodeLookup,
  streaming: boolean,
  sessionRunning: boolean,
): RainSource[] {
  const sources: RainSource[] = []
  for (const key of order) {
    const node = getNode(key)
    if (node === undefined || !isVisibleNode(node)) continue
    if (node.kind === 'assistant-step') {
      const live = streaming || assistantStatus(node) === 'running'
      const text = assistantText(node)
      if (text !== '') sources.push({ id: rainSourceId(key, 'text'), stream: 'text', text, live })
      const reasoning = assistantReasoningText(node)
      if (reasoning !== '') {
        sources.push({ id: rainSourceId(key, 'reasoning'), stream: 'reasoning', text: reasoning, live })
      }
    } else if (node.kind === 'tool-call') {
      const text = toolCallText(node)
      if (text === '') continue
      sources.push({
        id: rainSourceId(key, 'tool'),
        stream: 'tool',
        text,
        live: streaming || sessionRunning || toolCallLive(node),
      })
    }
  }
  return sources
}

/**
 * Newly appended characters between two snapshots of the same source. Prefix growth yields
 * only the suffix; truncation yields null so already-fed characters never rain twice; a
 * non-prefix rewrite is fed whole.
 */
export function rainTextDelta(previous: string, next: string): string | null {
  if (next === previous) return null
  if (next.startsWith(previous)) return next.length > previous.length ? next.slice(previous.length) : null
  if (previous.startsWith(next)) return null
  return next !== '' ? next : null
}
