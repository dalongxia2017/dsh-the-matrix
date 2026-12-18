// Wire guards for the `thematrix` projection view. The client re-validates the wire payload
// defensively (it may be undefined while the projection is still loading).
import { normalizeConfig } from '../shared/config.ts'
import type { MatrixConfig } from '../shared/config.ts'
import { MATRIX_PROJECTION_KEY, matrixWireView, type MatrixProjectionState } from '../shared/protocol.ts'
import type { ApprovalView } from '../shared/types.ts'

export const MATRIX_WIRE_KEY = MATRIX_PROJECTION_KEY

/** Wire view of a projection state (identity, reference-stable). */
export function matrixWire(state: MatrixProjectionState): MatrixProjectionState {
  return matrixWireView(state)
}

/** Defensive structural check of a wire payload received from the host. */
export function isMatrixWireState(value: unknown): value is MatrixProjectionState {
  if (typeof value !== 'object' || value === null) return false
  const record = value as { readonly pending?: unknown; readonly config?: unknown }
  if (!Array.isArray(record.pending)) return false
  if (typeof record.config !== 'object' || record.config === null) return false
  return record.pending.every(item => typeof item === 'object' && item !== null
    && typeof (item as { readonly id?: unknown }).id === 'string')
}

/** Normalize whatever the wire carries into `{ approvals, config }`; safe for undefined. */
export function readMatrixWire(value: unknown): {
  readonly approvals: readonly ApprovalView[]
  readonly config: MatrixConfig
} {
  if (!isMatrixWireState(value)) return { approvals: [], config: normalizeConfig(undefined) }
  return { approvals: value.pending, config: normalizeConfig(value.config) }
}
