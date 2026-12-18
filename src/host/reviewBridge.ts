// Host-side review helpers. Pending reviews have exactly two native sources:
//   1. `approval/asked` → `approval/decided` audit events (folded by the thematrix projection), and
//   2. the host `userQuestions` projection (`active` entries: user questions and plan confirmations).
// Model text is never parsed for keywords, and nothing here ever approves, rejects or answers.
import { buildReviewItems } from '../shared/state.ts'
import type { ApprovalView, PendingUserQuestionView, ReviewItem, UserQuestionsProjectionView } from '../shared/types.ts'

/** Both native review sources combined into one ordered, read-only list. */
export function resolveReviewItems(
  approvals: readonly ApprovalView[] | undefined,
  questions: UserQuestionsProjectionView | undefined,
): ReviewItem[] {
  return buildReviewItems(approvals, questions?.active)
}

/** Ids of approvals still waiting for a human decision, in ask order. */
export function pendingApprovalIds(approvals: readonly ApprovalView[] | undefined): string[] {
  if (!Array.isArray(approvals)) return []
  return approvals.filter(item => typeof item === 'object' && item !== null && typeof item.id === 'string').map(item => item.id)
}

/** A question item is pending while it is in the host's `active` list (regardless of `open`/`continued`). */
export function isPendingQuestion(callId: string, questions: readonly PendingUserQuestionView[] | undefined): boolean {
  if (!Array.isArray(questions)) return false
  return questions.some(item => item.callId === callId)
}
