// Host projection folding + wire contract for the `thematrix` session projection.
// Pure and synchronous: the projection runtime calls `apply(state, event)` for every appended event.
import type { ApprovalView } from './types.ts'
import type { MatrixConfig } from './config.ts'

export const MATRIX_PROJECTION_KEY = 'thematrix'
export const MATRIX_STATE_VERSION = 1

/** State of the projection. `wire.view` returns this exact object so publication is reference-driven. */
export interface MatrixProjectionState {
  readonly pending: readonly ApprovalView[]
  readonly config: MatrixConfig
}

export interface SessionEventLike {
  readonly type?: unknown
  readonly time?: unknown
  readonly data?: unknown
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function initMatrixState(config: MatrixConfig): MatrixProjectionState {
  return { pending: [], config }
}

/**
 * Fold approval audit events into the pending list.
 *  - `approval/asked`   { id, toolName, callId?, reason? } appends a pending approval (deduped by id)
 *  - `approval/decided` { id, outcome } removes it
 *  - `turn/end`         clears leftovers: approvals only exist inside an open turn
 * Any other event returns the same state reference (no publication).
 */
export function applyMatrixEvent(state: MatrixProjectionState, event: SessionEventLike): MatrixProjectionState {
  if (!isRecord(event)) return state
  const data = event.data
  if (!isRecord(data)) return state
  if (event.type === 'approval/asked') {
    const id = data.id
    if (typeof id !== 'string' || id === '') return state
    if (state.pending.some(item => item.id === id)) return state
    const toolName = typeof data.toolName === 'string' && data.toolName !== '' ? data.toolName : 'tool'
    const askedAt = typeof event.time === 'number' && Number.isFinite(event.time) ? event.time : 0
    const item: ApprovalView = {
      id,
      toolName,
      askedAt,
      ...(typeof data.callId === 'string' && data.callId !== '' ? { callId: data.callId } : {}),
      ...(typeof data.reason === 'string' && data.reason !== '' ? { reason: data.reason } : {}),
    }
    return { ...state, pending: [...state.pending, item] }
  }
  if (event.type === 'approval/decided') {
    const id = data.id
    if (typeof id !== 'string') return state
    if (!state.pending.some(item => item.id === id)) return state
    return { ...state, pending: state.pending.filter(item => item.id !== id) }
  }
  if (event.type === 'turn/end') {
    if (state.pending.length === 0) return state
    return { ...state, pending: [] }
  }
  return state
}

/** Wire view: identity. Reference stability is what suppresses redundant publications. */
export function matrixWireView(state: MatrixProjectionState): MatrixProjectionState {
  return state
}

/** Minimal schema surface required by the projection runtime (it only calls `.parse`). */
export interface ProjectionSchemaLike<T> {
  parse(value: unknown): T
}

/** Pass-through schema: state is produced by our own pure fold and is plain JSON by construction. */
export function identitySchema<T>(): ProjectionSchemaLike<T> {
  return { parse: (value: unknown): T => value as T }
}

/** Definition handed to `ctx.sessionProjections.register(...)` on the host. */
export function createMatrixProjection(config: MatrixConfig) {
  return {
    key: MATRIX_PROJECTION_KEY,
    stateVersion: MATRIX_STATE_VERSION,
    stateSchema: identitySchema<MatrixProjectionState>(),
    init: (): MatrixProjectionState => initMatrixState(config),
    apply: applyMatrixEvent,
    wire: {
      viewSchema: identitySchema<MatrixProjectionState>(),
      view: matrixWireView,
    },
  }
}
