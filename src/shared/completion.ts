// Pure derivation of the final answer shown by the completion overlay.
// Only visible, settled assistant text from the latest turn is eligible; reasoning, tool data,
// errors, historical turns and partial streams never reach the result card.
import { assistantStatus, assistantText, isVisibleNode } from './selectors.ts'
import type { RawChatNode, RawNodeLookup } from './types.ts'

export interface CompletionResult {
  /** Stable key of the final assistant step, used to open the overlay once per completed turn. */
  readonly id: string
  /** Verbatim visible answer text, with all text blocks of the final step concatenated. */
  readonly text: string
}

/**
 * Select the final returned text of the latest user turn.
 *
 * The newest visible user/steering node starts a new turn boundary. Within that turn only the
 * last visible assistant step counts: if it is still running, interrupted or has no answer text,
 * there is no completed result yet. Older turns and earlier interim steps are never shown.
 */
export function selectCompletion(order: readonly string[], getNode: RawNodeLookup): CompletionResult | undefined {
  let finalKey: string | undefined
  let finalNode: RawChatNode | undefined
  for (const key of order) {
    const node = getNode(key)
    if (node === undefined || !isVisibleNode(node)) continue
    if (node.kind === 'user' || node.kind === 'steering') {
      finalKey = undefined
      finalNode = undefined
      continue
    }
    if (node.kind === 'assistant-step') {
      finalKey = key
      finalNode = node
    }
  }
  if (finalKey === undefined || finalNode === undefined) return undefined
  if (assistantStatus(finalNode) !== 'settled') return undefined
  const text = assistantText(finalNode)
  if (text.trim() === '') return undefined
  return { id: `assistant:${finalKey}`, text }
}
