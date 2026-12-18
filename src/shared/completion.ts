// Pure derivation of the final answer shown by the completion overlay.
// Only visible, settled assistant text from the latest fully finished turn is eligible;
// reasoning, tool data, errors, historical turns and partial streams never reach the card.
import { assistantStatus, assistantText, isVisibleNode } from './selectors.ts'
import type { MatrixMode, RawChatNode, RawNodeLookup } from './types.ts'

export interface CompletionResult {
  /** Stable key of the final assistant step, used to open the overlay once per completed turn. */
  readonly id: string
  /** Verbatim visible answer text, with all text blocks of the final step concatenated. */
  readonly text: string
}

export interface CompletionVisibilityInput {
  readonly mode: MatrixMode
  /** Completion derived from the current chat snapshot, if any. */
  readonly current?: CompletionResult
  /** Completion that finished live while this view was open. */
  readonly live?: CompletionResult
  readonly dismissedId: string | null
}

export interface CompletionVisibility {
  /** Whether the result dialog should currently be on screen. */
  readonly open: boolean
  /** Whether the dismissed live result can be opened again from the stage trigger. */
  readonly reopenable: boolean
}

export interface SelectCompletionOptions {
  /** While the host session is still running the turn is open, so there is no final result yet. */
  readonly sessionRunning?: boolean
}

export interface CompletionSnapshot {
  /** The final result that was live in the view, kept verbatim for later remounts. */
  readonly result: CompletionResult
  /** Whether the user dismissed the dialog (true restores only the manual reopen trigger). */
  readonly dismissed: boolean
}

export interface CompletionLedger {
  load(sessionId: string | undefined): CompletionSnapshot | undefined
  save(sessionId: string | undefined, snapshot: CompletionSnapshot): void
  clear(sessionId: string | undefined): void
}

/**
 * Memory-only per-session store for the latest completed result. It survives the view being
 * unmounted (switching to another view or session and back) within this page load, so the final
 * text — including its open/dismissed state — can be restored. A page reload starts afresh.
 */
export function createCompletionLedger(maxSessions = 8): CompletionLedger {
  const snapshots = new Map<string, CompletionSnapshot>()
  const limit = Number.isFinite(maxSessions) && maxSessions > 0 ? Math.floor(maxSessions) : 8
  const keyFor = (sessionId: string | undefined): string => sessionId ?? 'none'
  return {
    load(sessionId) {
      const key = keyFor(sessionId)
      const snapshot = snapshots.get(key)
      if (snapshot === undefined) return undefined
      snapshots.delete(key)
      snapshots.set(key, snapshot)
      return snapshot
    },
    save(sessionId, snapshot) {
      const key = keyFor(sessionId)
      snapshots.delete(key)
      snapshots.set(key, { result: { ...snapshot.result }, dismissed: snapshot.dismissed })
      while (snapshots.size > limit) {
        const oldest = snapshots.keys().next().value
        if (oldest === undefined) break
        snapshots.delete(oldest)
      }
    },
    clear(sessionId) {
      snapshots.delete(keyFor(sessionId))
    },
  }
}

/**
 * Resolve the completion dialog and its reopen trigger from the live result and the current
 * chat snapshot. The trigger only ever reopens the same live result the user dismissed; a new
 * turn, a session switch, a history baseline or a non-idle stage hides both surfaces.
 */
export function deriveCompletionVisibility(input: CompletionVisibilityInput): CompletionVisibility {
  const liveId = input.live?.id
  const eligible = input.mode === 'idle' && liveId !== undefined && input.current?.id === liveId
  if (!eligible) return { open: false, reopenable: false }
  if (input.dismissedId === liveId) return { open: false, reopenable: true }
  return { open: true, reopenable: false }
}

/**
 * Select the final returned text of the latest user turn.
 *
 * The newest visible user/steering node starts a new turn boundary. Within that turn only the
 * last visible assistant step counts, and only once the whole turn is finished: a running host
 * session, a running/interrupted final step, a tool call that still comes after that step, or
 * missing answer text all mean there is no final result yet. Older turns and earlier interim
 * steps are never shown, and the returned text always comes from the very last output step.
 */
export function selectCompletion(
  order: readonly string[],
  getNode: RawNodeLookup,
  options: SelectCompletionOptions = {},
): CompletionResult | undefined {
  if (options.sessionRunning === true) return undefined
  let finalKey: string | undefined
  let finalNode: RawChatNode | undefined
  let finalIndex = -1
  let lastToolIndex = -1
  for (let index = 0; index < order.length; index += 1) {
    const key = order[index]
    if (key === undefined) continue
    const node = getNode(key)
    if (node === undefined || !isVisibleNode(node)) continue
    if (node.kind === 'user' || node.kind === 'steering') {
      finalKey = undefined
      finalNode = undefined
      finalIndex = -1
      lastToolIndex = -1
      continue
    }
    if (node.kind === 'assistant-step') {
      finalKey = key
      finalNode = node
      finalIndex = index
      continue
    }
    if (node.kind === 'tool-call') lastToolIndex = index
  }
  if (finalKey === undefined || finalNode === undefined) return undefined
  // A tool call after the last assistant step means the model's latest output was not a final
  // answer; the preceding settled text is only an interim plan, so keep waiting.
  if (finalIndex < lastToolIndex) return undefined
  if (assistantStatus(finalNode) !== 'settled') return undefined
  const text = assistantText(finalNode)
  if (text.trim() === '') return undefined
  return { id: `assistant:${finalKey}`, text }
}
