import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  approvalReviewId, buildReviewItems, deriveMode, isReviewPanelVisible, questionReviewId,
} from '../../src/shared/state.ts'

test('mode priority is terminal error > pending reviews > active work > idle', () => {
  assert.equal(deriveMode({ hasPendingReviews: false, hasActiveError: false, isActive: false }), 'idle')
  assert.equal(deriveMode({ hasPendingReviews: false, hasActiveError: false, isActive: true }), 'active')
  assert.equal(deriveMode({ hasPendingReviews: true, hasActiveError: false, isActive: true }), 'review')
  assert.equal(deriveMode({ hasPendingReviews: true, hasActiveError: false, isActive: false }), 'review')
  assert.equal(deriveMode({ hasPendingReviews: true, hasActiveError: true, isActive: true }), 'error')
  assert.equal(deriveMode({ hasPendingReviews: false, hasActiveError: true, isActive: false }), 'error')
})

test('resting and reply-finished share idle green; only work in progress is active blue', () => {
  // No question asked yet (no activity) and the reply finished (activity back to idle) both land here.
  assert.equal(deriveMode({ hasPendingReviews: false, hasActiveError: false, isActive: false }), 'idle')
  // Thinking, generating, calling tools, retrying and processing all report a non-idle activity kind.
  assert.equal(deriveMode({ hasPendingReviews: false, hasActiveError: false, isActive: true }), 'active')
})

test('the review panel stays visible independently of the stage colour', () => {
  assert.equal(isReviewPanelVisible({ hasPendingReviews: true }), true)
  assert.equal(isReviewPanelVisible({ hasPendingReviews: false }), false)
})

test('buildReviewItems merges approvals then questions with stable ids and drops malformed entries', () => {
  const items = buildReviewItems(
    [
      { id: 'a1', toolName: 'pwsh', askedAt: 123, reason: '需要写入工作区' },
      { id: '', toolName: 'broken', askedAt: 1 },
    ],
    [
      {
        callId: 'q1', state: 'open',
        questions: [{ id: 'q1-1', question: '选哪个方案？', header: '方案', options: [{ label: 'A' }, { label: 'B', description: '更稳' }], multiSelect: false }],
      },
      { callId: 'q2', state: 'continued', questions: [] },
    ],
  )
  assert.equal(items.length, 3)
  assert.deepEqual(items[0], { kind: 'approval', id: 'approval:a1', toolName: 'pwsh', reason: '需要写入工作区', askedAt: 123 })
  assert.equal(items[1]?.kind, 'question')
  assert.equal(items[1]?.id, questionReviewId('q1'))
  assert.equal(items[2]?.kind === 'question' ? items[2].state : '', 'continued')
  assert.equal(approvalReviewId('x'), 'approval:x')
})

test('buildReviewItems tolerates undefined inputs', () => {
  assert.deepEqual(buildReviewItems(undefined, undefined), [])
})
