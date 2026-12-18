// Host-side registration of the `thematrix` session projection.
// The projection folds approval audit events into a pending list and carries the resolved
// plugin config on its wire view, so the client needs no private RPC and no host imports.
import type { MatrixConfig } from '../shared/config.ts'
import { createMatrixProjection } from '../shared/protocol.ts'

export interface ProjectionHandleLike {
  dispose(): void
}

/** The slice of the Cordis host context this plugin relies on. */
export interface ProjectionHostContext {
  readonly sessionProjections: {
    register(definition: unknown): Promise<ProjectionHandleLike> | ProjectionHandleLike
  }
  effect(execute: () => () => void, label?: string): unknown
}

/**
 * Register the projection on the host's Session Projection unit.
 * Registration is awaited asynchronously; disposal is wired through the plugin fiber so a
 * reload or disable removes the unit cleanly. A registration failure is reported locally and
 * never crashes the host: the client view then simply runs without approval detection.
 */
export function registerMatrixProjection(ctx: ProjectionHostContext, config: MatrixConfig): void {
  const definition = createMatrixProjection(config)
  ctx.effect(() => {
    let disposed = false
    let handle: ProjectionHandleLike | undefined
    let registration: Promise<ProjectionHandleLike> | ProjectionHandleLike
    try {
      registration = ctx.sessionProjections.register(definition)
    } catch (error) {
      reportFailure(error)
      return () => {}
    }
    Promise.resolve(registration).then((registered) => {
      if (disposed) {
        safeDispose(registered)
        return
      }
      handle = registered
    }, (error: unknown) => {
      reportFailure(error)
    })
    return () => {
      disposed = true
      if (handle !== undefined) {
        safeDispose(handle)
        handle = undefined
      }
    }
  }, 'the-matrix: thematrix session projection')
}

function safeDispose(handle: ProjectionHandleLike): void {
  try {
    handle.dispose()
  } catch {
    // The unit may already be gone with its owning fiber; nothing left to release.
  }
}

function reportFailure(error: unknown): void {
  const message = error instanceof Error ? error.message : String(error)
  // Local diagnostic only — never includes review content or session data.
  console.warn(`[dsh-the-matrix] could not register the thematrix projection: ${message}`)
}
