import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  assistantStatus, assistantText, isStreaming, isVisibleNode, nodeText, retryInfo, scanErrors, selectEntries, userText,
} from '../../src/shared/selectors.ts'
import type { RawChatNode, RawNodeLookup } from '../../src/shared/types.ts'

function lookup(nodes: Record<string, RawChatNode>): RawNodeLookup {
  return (key: string) => nodes[key]
}

function assistant(text: string, status: 'running' | 'settled' | 'interrupted' = 'settled'): RawChatNode {
  return {
    kind: 'assistant-step',
    visibility: 'visible',
    data: {
      status,
      blocks: [
        { kind: 'reasoning', text: 'hidden chain of thought' },
        { kind: 'text', text },
        { kind: 'tool-call', name: 'fs.write', argsRaw: '{}' },
      ],
    },
  }
}

test('assistantText reads only visible text blocks, never hidden reasoning or tool calls', () => {
  const node = assistant('hello world')
  assert.equal(assistantText(node), 'hello world')
  assert.equal(nodeText(node), 'hello world')
  assert.equal(assistantStatus(node), 'settled')
})

test('userText joins text blocks and maps images to a neutral placeholder', () => {
  const node: RawChatNode = {
    kind: 'user',
    data: { content: [{ type: 'text', text: 'line one' }, { type: 'image' }, { type: 'text', text: 'line two' }] },
  }
  assert.equal(userText(node), 'line one\n▣\nline two')
  assert.equal(nodeText(node), 'line one\n▣\nline two')
})

test('hidden nodes never produce text or transcript rows', () => {
  const hidden: RawChatNode = { kind: 'assistant-step', visibility: 'hidden', data: { status: 'settled', blocks: [{ kind: 'text', text: 'secret' }] } }
  assert.equal(isVisibleNode(hidden), false)
  assert.equal(nodeText(hidden), '')
  assert.deepEqual(selectEntries(['h'], lookup({ h: hidden })), [])
})

test('selectEntries keeps visible assistant, user and in-flight retry rows in order', () => {
  const nodes: Record<string, RawChatNode> = {
    u1: { kind: 'user', visibility: 'visible', data: { content: [{ type: 'text', text: 'hi' }] } },
    ctx: { kind: 'context', visibility: 'visible', data: {} },
    a1: assistant('', 'running'),
    r1: { kind: 'model-retry', visibility: 'visible', data: { inFlight: true, attempts: 2, current: 1 } },
    r2: { kind: 'model-retry', visibility: 'visible', data: { inFlight: false } },
    e1: { kind: 'turn-error', visibility: 'visible', data: { message: 'boom', turn: 1, step: 2, seq: 9 } },
  }
  const get = lookup(nodes)
  assert.deepEqual(selectEntries(Object.keys(nodes), get), [
    { key: 'u1', kind: 'user' },
    { key: 'a1', kind: 'assistant' },
    { key: 'r1', kind: 'retry' },
  ])
  assert.equal(isStreaming(Object.keys(nodes), get), true)
  assert.equal(isStreaming(['u1', 'e1'], get), false)
  assert.deepEqual(retryInfo(nodes.r1 as RawChatNode), { inFlight: true, attempts: 2, current: 1 })
  assert.equal(retryInfo(nodes.r2 as RawChatNode), undefined)
})

test('a trailing turn-error stays active until a later attempt supersedes it', () => {
  const nodes: Record<string, RawChatNode> = {
    e1: { kind: 'turn-error', visibility: 'visible', data: { message: '模型服务暂时不可用', code: 'SERVER_ERROR', turn: 2, step: 3, seq: 40, time: 1700 } },
  }
  const active = scanErrors(['e1'], lookup(nodes))
  assert.equal(active.hasTurnError, true)
  assert.deepEqual(active.activeError, {
    id: 'turn:2:3:40', source: 'turn', message: '模型服务暂时不可用',
    turn: 2, step: 3, seq: 40, code: 'SERVER_ERROR', time: 1700,
  })
  assert.equal(active.retry, undefined)

  nodes.a2 = assistant('recovered', 'settled')
  assert.equal(scanErrors(['e1', 'a2'], lookup(nodes)).activeError, undefined, 'a later assistant step supersedes the error')

  nodes.r3 = { kind: 'model-retry', visibility: 'visible', data: { inFlight: true, attempts: 1, current: 1 } }
  const retryScan = scanErrors(['e1', 'r3'], lookup(nodes))
  assert.equal(retryScan.activeError, undefined, 'an automatic retry supersedes the error instead of turning the stage red')
  assert.deepEqual(retryScan.retry, { inFlight: true, attempts: 1, current: 1 })
  assert.equal(retryScan.hasTurnError, true)
})

test('session-open failures surface as a red incident with the host message verbatim', () => {
  const scan = scanErrors([], lookup({}), { error: { code: 'EPERM', message: '会话记录无法读取' } })
  assert.deepEqual(scan.activeError, { id: 'session-open', source: 'session-open', message: '会话记录无法读取', code: 'EPERM' })
  assert.equal(scanErrors([], lookup({}), undefined).activeError, undefined)
})
