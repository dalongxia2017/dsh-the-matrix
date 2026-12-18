// Host-side classification rules for terminal failures.
//
// The client reads the chat nodes the host already derived from `turn/end` and live state:
//   - `turn-error` nodes exist only for terminal failures of a turn (reason.kind === 'error',
//     aborted sign-out, or interruption) — never for `completed`, `blocked`, `max-tokens` or `forked`.
//   - `model-retry` nodes describe automatic retries that are still in flight: those are shown
//     locally and never turn the stage red.
//   - a tool error inside a running agent is a local tool annotation, not a stage-level incident.
// This module keeps the classification in one named place so it can be unit-tested.
import type { ErrorIncident } from '../shared/types.ts'

/** Structural view of a `turn/end` reason as appended by the host. */
export interface TurnEndReasonLike {
  readonly kind?: unknown
  readonly error?: { readonly message?: unknown; readonly code?: unknown } | unknown
}

/** True only when a turn really ended in an error state (not completed/blocked/max-tokens/forked). */
export function isTerminalTurnEnd(reason: TurnEndReasonLike | undefined): boolean {
  if (typeof reason !== 'object' || reason === null) return false
  return reason.kind === 'error' || reason.kind === 'aborted' || reason.kind === 'interrupted'
}

/** True when the turn end is a request error that the host will retry automatically. */
export function isRetryableTurnEnd(reason: TurnEndReasonLike | undefined): boolean {
  if (typeof reason !== 'object' || reason === null || reason.kind !== 'error') return false
  const code = typeof reason.error === 'object' && reason.error !== null && 'code' in reason.error
    ? String((reason.error as { readonly code?: unknown }).code ?? '')
    : ''
  return code === 'REQUEST_ERROR' || code === 'RATE_LIMIT' || code === 'OVERLOADED'
}

/**
 * Build a stage-level incident from a terminal turn error. The host-provided message is kept
 * verbatim; this function never invents a cause. `id` dedupes by turn + step + error sequence.
 */
export function incidentFromTurnError(input: {
  readonly turn?: number
  readonly step?: number
  readonly seq?: number
  readonly time?: number
  readonly message?: unknown
  readonly code?: unknown
}): ErrorIncident {
  const { turn, step, seq, time } = input
  const message = typeof input.message === 'string' ? input.message : ''
  const code = typeof input.code === 'string' && input.code !== '' ? input.code : undefined
  return {
    id: `turn:${turn ?? '?'}:${step ?? '?'}:${seq ?? '?'}`,
    source: 'turn',
    message,
    ...(turn !== undefined ? { turn } : {}),
    ...(step !== undefined ? { step } : {}),
    ...(seq !== undefined ? { seq } : {}),
    ...(code !== undefined ? { code } : {}),
    ...(time !== undefined ? { time } : {}),
  }
}
