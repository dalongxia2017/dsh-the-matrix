import { test } from 'node:test'
import assert from 'node:assert/strict'
import { incidentFromTurnError, isRetryableTurnEnd, isTerminalTurnEnd } from '../../src/host/errorBridge.ts'
import { isPendingQuestion, pendingApprovalIds, resolveReviewItems } from '../../src/host/reviewBridge.ts'

test('only error / aborted / interrupted turn ends count as terminal failures', () => {
  for (const kind of ['error', 'aborted', 'interrupted']) assert.equal(isTerminalTurnEnd({ kind }), true)
  for (const kind of ['completed', 'blocked', 'max-tokens', 'forked']) assert.equal(isTerminalTurnEnd({ kind }), false)
  assert.equal(isTerminalTurnEnd(undefined), false)
})

test('request errors that the host retries automatically are classified as retryable', () => {
  for (const code of ['REQUEST_ERROR', 'RATE_LIMIT', 'OVERLOADED']) {
    assert.equal(isRetryableTurnEnd({ kind: 'error', error: { code } }), true)
  }
  assert.equal(isRetryableTurnEnd({ kind: 'error', error: { code: 'ACCOUNT_QUOTA' } }), false)
  assert.equal(isRetryableTurnEnd({ kind: 'aborted', error: { code: 'REQUEST_ERROR' } }), false)
  assert.equal(isRetryableTurnEnd(undefined), false)
})

test('incidentFromTurnError keeps the host message verbatim and dedupes by turn + step + seq', () => {
  const incident = incidentFromTurnError({ turn: 3, step: 1, seq: 77, time: 2000, message: '模型返回了错误响应', code: 'SERVER_ERROR' })
  assert.equal(incident.id, 'turn:3:1:77')
  assert.equal(incident.source, 'turn')
  assert.equal(incident.message, '模型返回了错误响应')
  assert.equal(incident.code, 'SERVER_ERROR')
  const bare = incidentFromTurnError({ message: 42 })
  assert.equal(bare.message, '')
  assert.equal(bare.id, 'turn:?:?:?')
  assert.equal('code' in bare, false)
})

test('review bridge surfaces approvals and pending questions read-only', () => {
  const approvals = [{ id: 'a1', toolName: 'pwsh', askedAt: 1 }, { id: 'a2', toolName: 'fs', askedAt: 2 }]
  const items = resolveReviewItems(approvals, {
    active: [
      { callId: 'q1', state: 'open', questions: [{ id: 'q1-1', question: '继续吗？' }] },
      { callId: 'q2', state: 'continued', questions: [] },
    ],
    settled: [{ callId: 'q0', answers: [] }],
  })
  assert.deepEqual(items.map(item => item.id), ['approval:a1', 'approval:a2', 'question:q1', 'question:q2'])
  assert.deepEqual(items.filter(item => item.kind === 'approval').map(item => item.toolName), ['pwsh', 'fs'])
  assert.deepEqual(pendingApprovalIds(approvals), ['a1', 'a2'])
  assert.deepEqual(pendingApprovalIds(undefined), [])
  assert.equal(isPendingQuestion('q1', [{ callId: 'q1', state: 'open', questions: [] }]), true)
  assert.equal(isPendingQuestion('q0', [{ callId: 'q1', state: 'open', questions: [] }]), false)
  assert.equal(isPendingQuestion('q1', undefined), false)
  assert.deepEqual(resolveReviewItems(undefined, undefined), [])
})
