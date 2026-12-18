import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createCompletionLedger, deriveCompletionVisibility, selectCompletion } from '../../src/shared/completion.ts'
import type { RawChatNode, RawNodeLookup } from '../../src/shared/types.ts'

function lookup(nodes: Record<string, RawChatNode>): RawNodeLookup {
  return key => nodes[key]
}

function assistant(
  text: string | undefined,
  status: 'running' | 'settled' | 'interrupted' = 'settled',
  extraBlocks: readonly Record<string, unknown>[] = [],
): RawChatNode {
  return {
    kind: 'assistant-step',
    visibility: 'visible',
    data: {
      status,
      blocks: [
        ...extraBlocks,
        ...(text === undefined ? [] : [{ kind: 'text', text }]),
      ],
    },
  }
}

test('selectCompletion returns only the final settled visible assistant text', () => {
  const nodes: Record<string, RawChatNode> = {
    u1: { kind: 'user', visibility: 'visible', data: { content: [{ type: 'text', text: 'do the task' }] } },
    a1: assistant('done', 'settled', [
      { kind: 'reasoning', text: 'secret chain of thought' },
      { kind: 'tool-call', name: 'fs.write', argsRaw: '{"secret":true}' },
      { kind: 'image', url: 'never-read' },
    ]),
  }
  assert.deepEqual(selectCompletion(['u1', 'a1'], lookup(nodes)), { id: 'assistant:a1', text: 'done' })
})

test('selectCompletion concatenates text blocks verbatim and preserves whitespace', () => {
  const node: RawChatNode = {
    kind: 'assistant-step',
    visibility: 'visible',
    data: {
      status: 'settled',
      blocks: [
        { kind: 'text', text: '  第一段\n' },
        { kind: 'reasoning', text: 'hidden' },
        { kind: 'text', text: '\n  - second line  \n' },
      ],
    },
  }
  assert.deepEqual(selectCompletion(['a1'], lookup({ a1: node })), {
    id: 'assistant:a1',
    text: '  第一段\n\n  - second line  \n',
  })
})

test('selectCompletion ignores historical turns and earlier interim steps', () => {
  const nodes: Record<string, RawChatNode> = {
    u1: { kind: 'user', visibility: 'visible', data: {} },
    a1: assistant('old result'),
    u2: { kind: 'user', visibility: 'visible', data: {} },
    a2: assistant('I will inspect the repository first.'),
    t1: { kind: 'tool-call', visibility: 'visible', data: {} },
    a3: assistant('Final answer.'),
  }
  assert.deepEqual(selectCompletion(['u1', 'a1', 'u2', 'a2', 't1', 'a3'], lookup(nodes)), {
    id: 'assistant:a3',
    text: 'Final answer.',
  })
})

test('selectCompletion treats the latest steering node as the start of a new turn', () => {
  const nodes: Record<string, RawChatNode> = {
    u1: { kind: 'user', visibility: 'visible', data: {} },
    a1: assistant('first answer'),
    s1: { kind: 'steering', visibility: 'visible', data: { content: [{ type: 'text', text: 'also do this' }] } },
    a2: assistant('final after steering'),
  }
  assert.equal(selectCompletion(['u1', 'a1', 's1', 'a2'], lookup(nodes))?.text, 'final after steering')
})

test('selectCompletion reports no result while running, interrupted or before the next answer exists', () => {
  const running: Record<string, RawChatNode> = { u1: { kind: 'user', data: {} }, a1: assistant('partial', 'running') }
  assert.equal(selectCompletion(['u1', 'a1'], lookup(running)), undefined)
  running.a1 = assistant('stopped', 'interrupted')
  assert.equal(selectCompletion(['u1', 'a1'], lookup(running)), undefined)
  running.a1 = assistant('answered')
  assert.equal(selectCompletion(['u1', 'a1', 'u2'], lookup({ ...running, u2: { kind: 'user', data: {} } })), undefined)
})

test('selectCompletion requires the final step itself to carry non-whitespace answer text', () => {
  const nodes: Record<string, RawChatNode> = {
    a1: assistant('interim text'),
    a2: assistant(undefined, 'settled', [{ kind: 'reasoning', text: 'only thinking' }, { kind: 'tool-call', name: 'tool' }]),
  }
  assert.equal(selectCompletion(['a1', 'a2'], lookup(nodes)), undefined)
  nodes.a2 = assistant('  \n\t ')
  assert.equal(selectCompletion(['a1', 'a2'], lookup(nodes)), undefined)
})

test('selectCompletion ignores hidden nodes and tolerates missing or malformed snapshots', () => {
  const nodes: Record<string, RawChatNode> = {
    u1: { kind: 'user', visibility: 'hidden', data: {} },
    a1: assistant('visible final'),
    hidden: { kind: 'assistant-step', visibility: 'hidden', data: { status: 'settled', blocks: [{ kind: 'text', text: 'secret' }] } },
  }
  const get = lookup(nodes)
  assert.deepEqual(selectCompletion(['u1', 'a1', 'hidden', 'missing'], get), { id: 'assistant:a1', text: 'visible final' })
  assert.equal(selectCompletion([], get), undefined)
  const malformed: RawChatNode = { kind: 'assistant-step', visibility: 'visible', data: { status: 'settled', blocks: 'not-an-array' } }
  assert.equal(selectCompletion(['bad'], lookup({ bad: malformed })), undefined)
})

test('deriveCompletionVisibility turns a dismissed live result into a manual reopen trigger', () => {
  const done = { id: 'assistant:a2', text: 'final' }
  assert.deepEqual(deriveCompletionVisibility({ mode: 'idle', current: done, live: done, dismissedId: null }), {
    open: true,
    reopenable: false,
  })
  assert.deepEqual(deriveCompletionVisibility({ mode: 'idle', current: done, live: done, dismissedId: done.id }), {
    open: false,
    reopenable: true,
  })
  assert.deepEqual(deriveCompletionVisibility({ mode: 'idle', current: done, live: done, dismissedId: 'assistant:older' }), {
    open: true,
    reopenable: false,
  })
})

test('deriveCompletionVisibility hides dialog and trigger outside idle or for a stale live result', () => {
  const done = { id: 'assistant:a2', text: 'final' }
  assert.deepEqual(deriveCompletionVisibility({ mode: 'active', current: done, live: done, dismissedId: null }), {
    open: false,
    reopenable: false,
  })
  assert.deepEqual(deriveCompletionVisibility({ mode: 'review', current: done, live: done, dismissedId: done.id }), {
    open: false,
    reopenable: false,
  })
  assert.deepEqual(deriveCompletionVisibility({ mode: 'error', current: done, live: done, dismissedId: done.id }), {
    open: false,
    reopenable: false,
  })
  assert.deepEqual(deriveCompletionVisibility({ mode: 'idle', current: done, live: done, dismissedId: done.id }), {
    open: false,
    reopenable: true,
  })
  assert.deepEqual(deriveCompletionVisibility({ mode: 'idle', current: done, dismissedId: done.id }), {
    open: false,
    reopenable: false,
  })
  assert.deepEqual(deriveCompletionVisibility({ mode: 'idle', current: { id: 'assistant:a3', text: 'new' }, live: done, dismissedId: done.id }), {
    open: false,
    reopenable: false,
  })
})

test('selectCompletion waits for the host session to finish before reading the result', () => {
  const nodes: Record<string, RawChatNode> = {
    u1: { kind: 'user', visibility: 'visible', data: {} },
    a1: assistant('final text'),
  }
  assert.equal(selectCompletion(['u1', 'a1'], lookup(nodes), { sessionRunning: true }), undefined)
  assert.deepEqual(selectCompletion(['u1', 'a1'], lookup(nodes), { sessionRunning: false }), {
    id: 'assistant:a1',
    text: 'final text',
  })
})

test('selectCompletion never shows interim text when the latest output is a tool call', () => {
  const nodes: Record<string, RawChatNode> = {
    u1: { kind: 'user', visibility: 'visible', data: {} },
    a1: assistant('I will inspect the repository first.'),
    t1: { kind: 'tool-call', visibility: 'visible', data: {} },
  }
  // The settled interim step is not the final answer: the model's latest output is a tool call.
  assert.equal(selectCompletion(['u1', 'a1', 't1'], lookup(nodes)), undefined)
  nodes.a2 = assistant('Final answer.')
  assert.deepEqual(selectCompletion(['u1', 'a1', 't1', 'a2'], lookup(nodes)), {
    id: 'assistant:a2',
    text: 'Final answer.',
  })
  // A hidden tool node after the final answer is not new visible output and changes nothing.
  nodes.t2 = { kind: 'tool-call', visibility: 'hidden', data: {} }
  assert.deepEqual(selectCompletion(['u1', 'a1', 't1', 'a2', 't2'], lookup(nodes)), {
    id: 'assistant:a2',
    text: 'Final answer.',
  })
})

test('createCompletionLedger restores the per-session result and its dismissed state', () => {
  const ledger = createCompletionLedger()
  const done = { id: 'assistant:a1', text: 'final' }
  assert.equal(ledger.load('s1'), undefined)
  ledger.save('s1', { result: done, dismissed: false })
  assert.deepEqual(ledger.load('s1'), { result: done, dismissed: false })
  ledger.save('s1', { result: done, dismissed: true })
  assert.equal(ledger.load('s1')?.dismissed, true)
  assert.equal(ledger.load('s2'), undefined)
  ledger.clear('s1')
  assert.equal(ledger.load('s1'), undefined)
  ledger.save(undefined, { result: done, dismissed: false })
  assert.equal(ledger.load(undefined)?.result.text, 'final')
})

test('createCompletionLedger evicts the oldest session and refreshes recency on load', () => {
  const ledger = createCompletionLedger(2)
  const result = (id: string): { id: string; text: string } => ({ id, text: id })
  ledger.save('a', { result: result('a'), dismissed: false })
  ledger.save('b', { result: result('b'), dismissed: false })
  assert.equal(ledger.load('a')?.result.id, 'a')
  ledger.save('c', { result: result('c'), dismissed: false })
  assert.equal(ledger.load('b'), undefined)
  assert.equal(ledger.load('a')?.result.id, 'a')
  assert.equal(ledger.load('c')?.result.id, 'c')
})
