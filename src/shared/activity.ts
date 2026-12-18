// Pure activity-phase derivation over chat node snapshots.
// Reads structure only — reasoning text, tool arguments and tool output are never inspected.
import { assistantStatus, isVisibleNode } from './selectors.ts'
import type { RawChatNode, RawNodeLookup, RetryInfo } from './types.ts'

export type ActivityKind =
  | 'idle'
  | 'thinking'
  | 'generating'
  | 'tool-preparing'
  | 'tool-running'
  | 'retrying'
  | 'processing'

export type ToolPhase = 'preparing' | 'start'

export interface ActivityTool {
  readonly phase: ToolPhase
  readonly name?: string
  readonly callId?: string
}

export interface ActivityToolResult {
  /** Stable per call so the view can detect a newly finished call. */
  readonly id: string
  readonly callId?: string
  readonly name?: string
  readonly isError: boolean
}

export interface ActivityState {
  readonly kind: ActivityKind
  /** Selected active call for the tool phases (latest start, else latest preparing). */
  readonly tool?: ActivityTool
  /** Distinct active calls across the visible transcript, including nested sub-calls. */
  readonly toolCount: number
  readonly retryAttempt?: number
  /** Most recently finished visible call; only shown briefly by the view. */
  readonly latestToolResult?: ActivityToolResult
}

export interface ActivityInputs {
  readonly order: readonly string[]
  readonly getNode: RawNodeLookup
  readonly sessionRunning?: boolean
  readonly retry?: RetryInfo
}

interface ActiveEntry {
  readonly tool: ActivityTool
  readonly order: number
  readonly seq: number
}

interface ResultEntry {
  readonly result: ActivityToolResult
  readonly order: number
  readonly seq: number
}

interface CollectedTools {
  readonly active: ReadonlyMap<string, ActiveEntry>
  readonly results: ReadonlyMap<string, ResultEntry>
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined
}

function asPositiveInt(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : undefined
}

function isEarlier(a: { readonly order: number; readonly seq: number }, b: { readonly order: number; readonly seq: number }): boolean {
  return a.order < b.order || (a.order === b.order && a.seq < b.seq)
}

function latestOf<T extends { readonly order: number; readonly seq: number }>(entries: readonly T[]): T | undefined {
  let latest: T | undefined
  for (const entry of entries) {
    if (latest === undefined || isEarlier(latest, entry)) latest = entry
  }
  return latest
}

/**
 * Walk one `tool-call` root iteratively (subCalls can nest and may be cyclic in theory).
 * Only phase / kind / callId / name / isError / subCalls are read.
 */
function collectToolCall(root: unknown, orderIndex: number): CollectedTools {
  const active = new Map<string, ActiveEntry>()
  const results = new Map<string, ResultEntry>()
  const visited = new Set<object>()
  const stack: unknown[] = [root]
  let seq = 0
  while (stack.length > 0) {
    const current = stack.pop()
    if (!isRecord(current) || visited.has(current)) continue
    visited.add(current)
    const isRoot = seq === 0
    seq += 1
    const callId = asString(current.callId)
    const name = asString(current.name)
    const phase = current.phase === 'preparing' || current.phase === 'start' ? current.phase : undefined
    const key = callId !== undefined ? `call:${callId}` : `anon:${orderIndex}:${seq}`
    if (phase !== undefined) {
      const entry: ActiveEntry = {
        tool: {
          phase,
          ...(name !== undefined ? { name } : {}),
          ...(callId !== undefined ? { callId } : {}),
        },
        order: orderIndex,
        seq,
      }
      const existing = active.get(key)
      // A started call always outranks a preparing snapshot for the same call.
      const keepStarted = existing !== undefined && existing.tool.phase === 'start' && phase === 'preparing'
      if (!keepStarted) active.set(key, entry)
      results.delete(key)
    } else if (current.kind === 'tool-result' && !active.has(key)) {
      const result: ActivityToolResult = {
        id: `tool:${key}`,
        ...(callId !== undefined ? { callId } : {}),
        ...(name !== undefined ? { name } : {}),
        isError: current.isError === true,
      }
      // The top-level result finishes after the sub-calls nested inside it, so it is the
      // freshest notice for its node even though a depth-first walk popped it first.
      const resultSeq = isRoot ? Number.MAX_SAFE_INTEGER : seq
      const existing = results.get(key)
      if (existing === undefined || isEarlier(existing, { order: orderIndex, seq: resultSeq })) {
        results.set(key, { result, order: orderIndex, seq: resultSeq })
      }
    }
    const subCalls = current.subCalls
    if (Array.isArray(subCalls)) {
      // Push in reverse so the first sub-call is visited first (lower seq).
      for (let i = subCalls.length - 1; i >= 0; i -= 1) stack.push(subCalls[i])
    }
  }
  return { active, results }
}

type StepSignal = 'thinking' | 'generating' | 'neutral'

/** Latest effective block of a running assistant step. Reasoning content is never read. */
function runningStepSignal(node: RawChatNode): StepSignal {
  const data = isRecord(node.data) ? node.data : undefined
  const blocks = data !== undefined && Array.isArray(data.blocks) ? data.blocks : []
  for (let i = blocks.length - 1; i >= 0; i -= 1) {
    const block = blocks[i]
    if (!isRecord(block)) continue
    if (block.kind === 'reasoning') return 'thinking'
    if (block.kind === 'text') {
      if (typeof block.text === 'string' && block.text.length > 0) return 'generating'
      continue
    }
    if (block.kind === 'tool-call') return 'neutral'
  }
  return 'thinking'
}

/**
 * Derive the current activity phase.
 * Priority: running tool > preparing tool > automatic retry > thinking/generating > processing > idle.
 */
export function deriveActivity(input: ActivityInputs): ActivityState {
  const { order, getNode, sessionRunning = false, retry } = input
  const active = new Map<string, ActiveEntry>()
  const results = new Map<string, ResultEntry>()
  let lastRunningStep: RawChatNode | undefined
  for (let i = 0; i < order.length; i += 1) {
    const key = order[i]
    if (key === undefined) continue
    const node = getNode(key)
    if (node === undefined || !isVisibleNode(node)) continue
    if (node.kind === 'assistant-step') {
      if (assistantStatus(node) === 'running') lastRunningStep = node
      continue
    }
    if (node.kind !== 'tool-call') continue
    const data = isRecord(node.data) ? node.data : undefined
    if (data === undefined || data.root === undefined) continue
    const collected = collectToolCall(data.root, i)
    for (const [callKey, entry] of collected.active) {
      const existing = active.get(callKey)
      if (existing !== undefined && existing.tool.phase === 'start' && entry.tool.phase === 'preparing') continue
      active.set(callKey, entry)
      results.delete(callKey)
    }
    for (const [callKey, entry] of collected.results) {
      if (active.has(callKey)) continue
      const existing = results.get(callKey)
      if (existing === undefined || isEarlier(existing, entry)) results.set(callKey, entry)
    }
  }

  const activeEntries = [...active.values()]
  const started = activeEntries.filter((entry) => entry.tool.phase === 'start')
  const chosen = latestOf(started.length > 0 ? started : activeEntries)
  const latestResult = latestOf([...results.values()])

  const retryInFlight = retry?.inFlight === true
  const retryAttempt = retryInFlight ? asPositiveInt(retry.current) ?? asPositiveInt(retry.attempts) : undefined

  let kind: ActivityKind
  if (chosen !== undefined) {
    kind = chosen.tool.phase === 'start' ? 'tool-running' : 'tool-preparing'
  } else if (retryInFlight) {
    kind = 'retrying'
  } else if (lastRunningStep !== undefined) {
    const signal = runningStepSignal(lastRunningStep)
    if (signal === 'thinking') kind = 'thinking'
    else if (signal === 'generating') kind = 'generating'
    // A running step whose visible output is a tool call (or empty) is still working.
    else kind = 'processing'
  } else if (sessionRunning) {
    kind = 'processing'
  } else {
    kind = 'idle'
  }

  return {
    kind,
    toolCount: activeEntries.length,
    ...(chosen !== undefined ? { tool: chosen.tool } : {}),
    ...(retryAttempt !== undefined ? { retryAttempt } : {}),
    ...(latestResult !== undefined ? { latestToolResult: latestResult.result } : {}),
  }
}

export type ActivityText = (key: string, params?: Readonly<Record<string, string | number>>) => string

export type ActivityPresentationKind = ActivityKind | 'tool-succeeded' | 'tool-failed'

export interface ActivityPresentation {
  readonly kind: ActivityPresentationKind
  readonly label: string
  /** "+N" suffix when more than one tool call is active at once. */
  readonly more?: string
}

/**
 * Turn an activity state (and an optional transient finished-tool notice) into pill copy.
 * Returns undefined when the pill should stay hidden.
 */
export function describeActivity(
  activity: ActivityState,
  flash: ActivityToolResult | undefined,
  t: ActivityText,
): ActivityPresentation | undefined {
  if (
    flash !== undefined
    && activity.kind !== 'tool-preparing'
    && activity.kind !== 'tool-running'
    && activity.kind !== 'retrying'
  ) {
    const params = flash.name !== undefined ? { name: flash.name } : undefined
    if (flash.isError) {
      return {
        kind: 'tool-failed',
        label: t(params !== undefined ? 'activity.toolFailedNamed' : 'activity.toolFailed', params),
      }
    }
    return {
      kind: 'tool-succeeded',
      label: t(params !== undefined ? 'activity.toolSucceededNamed' : 'activity.toolSucceeded', params),
    }
  }
  switch (activity.kind) {
    case 'idle':
      return undefined
    case 'thinking':
      return { kind: 'thinking', label: t('activity.thinking') }
    case 'generating':
      return { kind: 'generating', label: t('activity.generating') }
    case 'processing':
      return { kind: 'processing', label: t('activity.processing') }
    case 'tool-preparing': {
      const name = activity.tool?.name
      return {
        kind: 'tool-preparing',
        label: t(name !== undefined ? 'activity.toolPreparingNamed' : 'activity.toolPreparing', name !== undefined ? { name } : undefined),
        ...(activity.toolCount > 1 ? { more: t('activity.more', { n: activity.toolCount - 1 }) } : {}),
      }
    }
    case 'tool-running': {
      const name = activity.tool?.name
      return {
        kind: 'tool-running',
        label: t(name !== undefined ? 'activity.toolRunningNamed' : 'activity.toolRunning', name !== undefined ? { name } : undefined),
        ...(activity.toolCount > 1 ? { more: t('activity.more', { n: activity.toolCount - 1 }) } : {}),
      }
    }
    case 'retrying': {
      const attempt = activity.retryAttempt
      return {
        kind: 'retrying',
        label: attempt !== undefined ? t('activity.retryingNamed', { n: attempt }) : t('activity.retrying'),
      }
    }
  }
}
