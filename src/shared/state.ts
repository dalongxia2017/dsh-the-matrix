// Mode derivation and review-item folding. Pure functions only.
import type {
  ApprovalView, MatrixMode, PendingUserQuestionView, ReviewItem,
} from './types.ts'

export interface ModeInputs {
  readonly hasPendingReviews: boolean
  readonly hasActiveError: boolean
  /** True while the assistant is doing work: thinking, generating, calling tools, retrying or processing. */
  readonly isActive: boolean
}

/**
 * Priority: terminal error (red) over pending review (yellow) over work in progress (blue),
 * falling back to resting or completed (green). "Has not asked anything yet" and "finished
 * replying" share the idle mode; only real work turns the stage blue.
 */
export function deriveMode(inputs: ModeInputs): MatrixMode {
  if (inputs.hasActiveError) return 'error'
  if (inputs.hasPendingReviews) return 'review'
  return inputs.isActive ? 'active' : 'idle'
}

/** The review panel is independent of the stage colour: it stays open while anything is pending. */
export function isReviewPanelVisible(inputs: Pick<ModeInputs, 'hasPendingReviews'>): boolean {
  return inputs.hasPendingReviews
}

/** Stable id of an approval review item. */
export function approvalReviewId(id: string): string {
  return `approval:${id}`
}

/** Stable id of a user-question review item. */
export function questionReviewId(callId: string): string {
  return `question:${callId}`
}

/**
 * Combine host approvals and the host `userQuestions` projection into the ordered review list.
 * Approvals come first (they block tool execution), then open questions in host order.
 */
export function buildReviewItems(
  approvals: readonly ApprovalView[] | undefined,
  questions: readonly PendingUserQuestionView[] | undefined,
): ReviewItem[] {
  const items: ReviewItem[] = []
  if (Array.isArray(approvals)) {
    for (const approval of approvals) {
      if (typeof approval !== 'object' || approval === null) continue
      if (typeof approval.id !== 'string' || approval.id === '') continue
      items.push({
        kind: 'approval',
        id: approvalReviewId(approval.id),
        toolName: typeof approval.toolName === 'string' && approval.toolName !== '' ? approval.toolName : 'tool',
        ...(typeof approval.reason === 'string' && approval.reason !== '' ? { reason: approval.reason } : {}),
        ...(typeof approval.askedAt === 'number' ? { askedAt: approval.askedAt } : {}),
      })
    }
  }
  if (Array.isArray(questions)) {
    for (const pending of questions) {
      if (typeof pending !== 'object' || pending === null) continue
      if (typeof pending.callId !== 'string' || pending.callId === '') continue
      const list = Array.isArray(pending.questions) ? pending.questions : []
      items.push({
        kind: 'question',
        id: questionReviewId(pending.callId),
        callId: pending.callId,
        state: pending.state === 'continued' ? 'continued' : 'open',
        questions: list,
      })
    }
  }
  return items
}
