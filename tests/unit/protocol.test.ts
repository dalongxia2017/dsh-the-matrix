import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_CONFIG } from '../../src/shared/config.ts'
import {
  MATRIX_PROJECTION_KEY, applyMatrixEvent, createMatrixProjection, initMatrixState, matrixWireView,
} from '../../src/shared/protocol.ts'

test('approval/asked appends a pending approval once and is deduplicated by id', () => {
  const s0 = initMatrixState(DEFAULT_CONFIG)
  const s1 = applyMatrixEvent(s0, { type: 'approval/asked', time: 1000, data: { id: 'a1', toolName: 'pwsh', callId: 'c1', reason: '写入文件' } })
  assert.notEqual(s1, s0)
  assert.deepEqual(s1.pending, [{ id: 'a1', toolName: 'pwsh', askedAt: 1000, callId: 'c1', reason: '写入文件' }])
  assert.equal(applyMatrixEvent(s1, { type: 'approval/asked', time: 1001, data: { id: 'a1', toolName: 'pwsh' } }), s1)
  assert.equal(applyMatrixEvent(s0, { type: 'approval/asked', data: { id: '' } }), s0)
})

test('approval/decided removes the approval; unknown ids and unrelated events keep the reference', () => {
  const s1 = applyMatrixEvent(initMatrixState(DEFAULT_CONFIG), { type: 'approval/asked', time: 1, data: { id: 'a1', toolName: 'pwsh' } })
  assert.equal(applyMatrixEvent(s1, { type: 'approval/decided', data: { id: 'other' } }), s1)
  assert.equal(applyMatrixEvent(s1, { type: 'assistant/message', data: { id: 'a1' } }), s1)
  assert.equal(applyMatrixEvent(s1, { type: 'turn/end', data: null }), s1)
  const s2 = applyMatrixEvent(s1, { type: 'approval/decided', data: { id: 'a1', outcome: 'allowed-once' } })
  assert.deepEqual(s2.pending, [])
  assert.equal(s2.config, DEFAULT_CONFIG)
})

test('turn/end clears leftovers only when something is pending', () => {
  const s0 = initMatrixState(DEFAULT_CONFIG)
  assert.equal(applyMatrixEvent(s0, { type: 'turn/end', data: {} }), s0)
  const s1 = applyMatrixEvent(s0, { type: 'approval/asked', time: 5, data: { id: 'x', toolName: 'tool' } })
  const s2 = applyMatrixEvent(s1, { type: 'turn/end', data: {} })
  assert.deepEqual(s2.pending, [])
  assert.notEqual(s2, s1)
})

test('projection definition exposes the thematrix key and an identity wire view', () => {
  const def = createMatrixProjection(DEFAULT_CONFIG)
  assert.equal(MATRIX_PROJECTION_KEY, 'thematrix')
  assert.equal(def.key, 'thematrix')
  assert.equal(def.stateVersion, 1)
  const state = def.init()
  assert.deepEqual(state.pending, [])
  assert.equal(matrixWireView(state), state)
  assert.equal(def.wire.view(state), state)
  assert.equal(def.stateSchema.parse(state), state)
  assert.equal(def.wire.viewSchema.parse(state), state)
  assert.equal(def.apply(state, { type: 'tool/call', data: {} }), state)
})
