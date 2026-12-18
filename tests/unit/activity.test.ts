import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  deriveActivity, describeActivity, type ActivityKind, type ActivityState, type ActivityToolResult,
} from '../../src/shared/activity.ts'
import type { RawChatNode, RawNodeLookup } from '../../src/shared/types.ts'
import { createTranslator } from '../../src/client/i18n/index.ts'
import zhCN from '../../src/client/i18n/zh-CN.ts'
import enUS from '../../src/client/i18n/en-US.ts'

function lookup(nodes: Record<string, RawChatNode>): RawNodeLookup {
  return (key: string) => nodes[key]
}

function step(status: 'running' | 'settled' | 'interrupted', blocks: readonly unknown[], visibility = 'visible'): RawChatNode {
  return { kind: 'assistant-step', visibility, data: { status, blocks } }
}

function tool(root: unknown, visibility = 'visible'): RawChatNode {
  return { kind: 'tool-call', visibility, data: { root } }
}

/** Install a getter that fails the test if production code reads a forbidden payload field. */
function trap(target: Record<string, unknown>, key: string): void {
  Object.defineProperty(target, key, {
    configurable: true,
    enumerable: true,
    get() {
      throw new Error(`must not read ${key}`)
    },
  })
}

test('idle when nothing runs; session.running and running steps without finer signal fall back to processing', () => {
  const settled = { a: step('settled', [{ kind: 'text', text: 'done' }]) }
  assert.deepEqual(deriveActivity({ order: ['a'], getNode: lookup(settled) }), { kind: 'idle', toolCount: 0 })

  assert.equal(deriveActivity({ order: [], getNode: lookup({}), sessionRunning: true }).kind, 'processing')

  const emptyRunning = { a: step('running', []) }
  assert.equal(deriveActivity({ order: ['a'], getNode: lookup(emptyRunning) }).kind, 'thinking')

  const hiddenRunning = { say: step('running', [{ kind: 'reasoning' }], 'hidden') }
  assert.equal(deriveActivity({ order: ['say'], getNode: lookup(hiddenRunning) }).kind, 'idle')
  assert.equal(deriveActivity({ order: ['say'], getNode: lookup(hiddenRunning), sessionRunning: true }).kind, 'processing')
})

test('running step signal follows the latest effective block and never reads reasoning text', () => {
  const reasoning: Record<string, unknown> = { kind: 'reasoning' }
  trap(reasoning, 'text')
  const text = (value: string): Record<string, unknown> => ({ kind: 'text', text: value })
  const cases: ReadonlyArray<readonly [readonly unknown[], ActivityKind]> = [
    [[reasoning], 'thinking'],
    [[reasoning, text('')], 'thinking'],
    [[reasoning, text('Hello')], 'generating'],
    [[text('Hello'), reasoning], 'thinking'],
    [[text('Hello'), { kind: 'image', attachment: 'x' }], 'generating'],
    [[text('Hello'), { kind: 'tool-call', name: 'x', argsRaw: 'secret' }], 'processing'],
  ]
  for (const [blocks, expected] of cases) {
    const nodes = { s: step('running', blocks) }
    assert.equal(deriveActivity({ order: ['s'], getNode: lookup(nodes) }).kind, expected)
  }
})

test('only the latest visible running assistant step decides the signal', () => {
  const nodes: Record<string, RawChatNode> = {
    old: step('running', [{ kind: 'text', text: 'old' }]),
    newer: step('running', [{ kind: 'reasoning' }]),
    settled: step('settled', [{ kind: 'text', text: 'done' }]),
  }
  const getNode = lookup(nodes)
  assert.equal(deriveActivity({ order: ['old', 'newer', 'settled'], getNode }).kind, 'thinking')
  assert.equal(deriveActivity({ order: ['newer', 'old', 'settled'], getNode }).kind, 'generating')
  assert.equal(deriveActivity({ order: ['settled'], getNode }).kind, 'idle')
})

test('tool-call roots report preparing/running and never read args or raw payloads', () => {
  const preparingRoot: Record<string, unknown> = { phase: 'preparing', callId: 'c1', name: 'fs.write', args: { path: 'secret' } }
  trap(preparingRoot, 'args')
  const prep = deriveActivity({ order: ['t'], getNode: lookup({ t: tool(preparingRoot) }) })
  assert.deepEqual(prep, {
    kind: 'tool-preparing',
    toolCount: 1,
    tool: { phase: 'preparing', name: 'fs.write', callId: 'c1' },
  })

  const runningRoot: Record<string, unknown> = { phase: 'start', callId: 'c2', name: 'bash', argsRaw: '{}' }
  trap(runningRoot, 'argsRaw')
  const run = deriveActivity({ order: ['t'], getNode: lookup({ t: tool(runningRoot) }) })
  assert.equal(run.kind, 'tool-running')
  assert.deepEqual(run.tool, { phase: 'start', name: 'bash', callId: 'c2' })
})

test('nested subCalls are walked, deduped by callId, and a started call outranks preparing', () => {
  const root = {
    phase: 'preparing',
    callId: 'r1',
    name: 'task',
    subCalls: [
      { phase: 'start', callId: 'c1', name: 'grep' },
      { phase: 'preparing', callId: 'c2', name: 'read' },
      { phase: 'start', callId: 'c1', name: 'grep' },
      { phase: 'start', callId: 'c3', name: 'write' },
    ],
  }
  const derived = deriveActivity({ order: ['t'], getNode: lookup({ t: tool(root) }) })
  assert.equal(derived.kind, 'tool-running')
  assert.equal(derived.toolCount, 4)
  assert.deepEqual(derived.tool, { phase: 'start', name: 'write', callId: 'c3' })
})

test('callId-less sub-calls stay distinct and cyclic subCalls terminate', () => {
  const a: Record<string, unknown> = { phase: 'preparing', name: 'a', subCalls: [] }
  const b: Record<string, unknown> = { phase: 'preparing', name: 'b', subCalls: [a] }
  ;(a.subCalls as unknown[]).push(b)
  const derived = deriveActivity({ order: ['t'], getNode: lookup({ t: tool(a) }) })
  assert.equal(derived.kind, 'tool-preparing')
  assert.equal(derived.toolCount, 2)
  assert.equal(derived.tool?.name, 'b')
})

test('callId-less calls in different nodes count separately and the later node wins', () => {
  const nodes: Record<string, RawChatNode> = {
    a: tool({ phase: 'preparing', name: 'one' }),
    b: tool({ phase: 'start', name: 'two' }),
  }
  const derived = deriveActivity({ order: ['a', 'b'], getNode: lookup(nodes) })
  assert.equal(derived.kind, 'tool-running')
  assert.equal(derived.toolCount, 2)
  assert.equal(derived.tool?.name, 'two')
})

test('tool results report the latest outcome without reading payloads', () => {
  const root: Record<string, unknown> = { kind: 'tool-result', callId: 'c1', name: 'grep', isError: false }
  trap(root, 'content')
  trap(root, 'error')
  trap(root, 'args')
  trap(root, 'call')
  const ok = deriveActivity({ order: ['t'], getNode: lookup({ t: tool(root) }) })
  assert.equal(ok.kind, 'idle')
  assert.equal(ok.toolCount, 0)
  assert.deepEqual(ok.latestToolResult, { id: 'tool:call:c1', callId: 'c1', name: 'grep', isError: false })

  const failedRoot: Record<string, unknown> = { kind: 'tool-result', callId: 'c2', name: 'bash', isError: true }
  const failed = deriveActivity({ order: ['t'], getNode: lookup({ t: tool(failedRoot) }) })
  assert.equal(failed.kind, 'idle')
  assert.equal(failed.latestToolResult?.isError, true)
})

test('activity priority: running tool > preparing tool > retry > step signal > fallback', () => {
  const nodes: Record<string, RawChatNode> = {
    s: step('running', [{ kind: 'reasoning' }]),
    t1: tool({ phase: 'preparing', callId: 'p1', name: 'read' }),
    t2: tool({ phase: 'start', callId: 's1', name: 'bash' }),
  }
  const getNode = lookup(nodes)
  const retry = { inFlight: true, current: 2, attempts: 3 }
  assert.equal(deriveActivity({ order: ['s', 't1'], getNode, retry }).kind, 'tool-preparing')
  const withStart = deriveActivity({ order: ['s', 't1', 't2'], getNode, retry })
  assert.equal(withStart.kind, 'tool-running')
  assert.equal(withStart.toolCount, 2)
  assert.equal(withStart.tool?.name, 'bash')
  const retrying = deriveActivity({ order: ['s'], getNode, retry })
  assert.equal(retrying.kind, 'retrying')
  assert.equal(retrying.retryAttempt, 2)
  assert.equal(deriveActivity({ order: ['s'], getNode }).kind, 'thinking')
})

test('retry attempts fall back to attempts count and ignore non in-flight retries', () => {
  const withAttempts = deriveActivity({ order: [], getNode: lookup({}), retry: { inFlight: true, attempts: 3 } })
  assert.equal(withAttempts.kind, 'retrying')
  assert.equal(withAttempts.retryAttempt, 3)

  const generic = deriveActivity({ order: [], getNode: lookup({}), retry: { inFlight: true } })
  assert.equal(generic.kind, 'retrying')
  assert.equal(generic.retryAttempt, undefined)

  const ended = deriveActivity({ order: [], getNode: lookup({}), retry: { inFlight: false, current: 2 } })
  assert.equal(ended.kind, 'idle')
})

test('hidden or malformed tool nodes are ignored', () => {
  const hidden = tool({ phase: 'start', callId: 'x', name: 'bash' }, 'hidden')
  assert.equal(deriveActivity({ order: ['h'], getNode: lookup({ h: hidden }) }).kind, 'idle')

  const malformed: RawChatNode[] = [
    { kind: 'tool-call', visibility: 'visible', data: null },
    { kind: 'tool-call', visibility: 'visible', data: {} },
    { kind: 'tool-call', visibility: 'visible', data: { root: 'nope' } },
    { kind: 'tool-call', visibility: 'visible', data: { root: [] } },
  ]
  for (const node of malformed) {
    const derived = deriveActivity({ order: ['m'], getNode: lookup({ m: node }) })
    assert.equal(derived.kind, 'idle')
    assert.equal(derived.toolCount, 0)
  }
})

test('a top-level result outranks nested sub-call results, and a running call outranks its result', () => {
  const rootResult = {
    kind: 'tool-result', callId: 'parent', name: 'task', isError: false,
    subCalls: [
      { kind: 'tool-result', callId: 'child1', name: 'grep', isError: false },
      { kind: 'tool-result', callId: 'child2', name: 'read', isError: true },
    ],
  }
  const derived = deriveActivity({ order: ['t'], getNode: lookup({ t: tool(rootResult) }) })
  assert.equal(derived.kind, 'idle')
  assert.equal(derived.latestToolResult?.callId, 'parent')
  assert.equal(derived.toolCount, 0)

  const runningRoot = {
    phase: 'start', callId: 'c1', name: 'bash',
    subCalls: [
      { kind: 'tool-result', callId: 'c1', name: 'bash', isError: false },
      { kind: 'tool-result', callId: 'c2', name: 'grep', isError: false },
    ],
  }
  const running = deriveActivity({ order: ['t'], getNode: lookup({ t: tool(runningRoot) }) })
  assert.equal(running.kind, 'tool-running')
  assert.equal(running.toolCount, 1)
  assert.equal(running.latestToolResult?.callId, 'c2')
})

test('the newest visible result becomes latestToolResult', () => {
  const nodes: Record<string, RawChatNode> = {
    t1: tool({ kind: 'tool-result', callId: 'c1', name: 'a', isError: false }),
    t2: tool({ kind: 'tool-result', callId: 'c2', name: 'b', isError: true }),
  }
  const derived = deriveActivity({ order: ['t1', 't2'], getNode: lookup(nodes) })
  assert.equal(derived.latestToolResult?.callId, 'c2')
  assert.equal(derived.latestToolResult?.isError, true)
})

test('describeActivity maps phases to concise labels and keeps flash behind active work', () => {
  const t = createTranslator('zh-CN')
  const base = (kind: ActivityKind): ActivityState => ({ kind, toolCount: 0 })
  const flash: ActivityToolResult = { id: 'tool:call:c1', callId: 'c1', name: 'grep', isError: false }

  assert.equal(describeActivity(base('idle'), undefined, t), undefined)
  assert.deepEqual(describeActivity(base('thinking'), undefined, t), { kind: 'thinking', label: '思考中' })
  assert.deepEqual(describeActivity(base('generating'), undefined, t), { kind: 'generating', label: '生成中' })
  assert.deepEqual(describeActivity(base('processing'), undefined, t), { kind: 'processing', label: '处理中' })

  const preparing: ActivityState = {
    kind: 'tool-preparing', toolCount: 2, tool: { phase: 'preparing', name: 'fs.write' },
  }
  assert.deepEqual(describeActivity(preparing, undefined, t), {
    kind: 'tool-preparing', label: '准备调用工具 · fs.write', more: '+1',
  })

  const running: ActivityState = { kind: 'tool-running', toolCount: 1, tool: { phase: 'start' } }
  assert.deepEqual(describeActivity(running, undefined, t), { kind: 'tool-running', label: '调用工具' })

  assert.deepEqual(describeActivity({ kind: 'retrying', toolCount: 0, retryAttempt: 2 }, undefined, t), {
    kind: 'retrying', label: '重试中 · 第 2 次',
  })
  assert.deepEqual(describeActivity(base('retrying'), undefined, t), { kind: 'retrying', label: '重试中' })

  // A fresh finished-tool flash replaces quieter phases, but never an active tool or retry.
  assert.deepEqual(describeActivity(base('idle'), flash, t), { kind: 'tool-succeeded', label: '工具完成 · grep' })
  assert.deepEqual(describeActivity(base('generating'), { id: 'x', name: 'bash', isError: true }, t), {
    kind: 'tool-failed', label: '工具失败 · bash',
  })
  assert.deepEqual(describeActivity(running, flash, t), { kind: 'tool-running', label: '调用工具' })

  const en = createTranslator('en-US')
  assert.deepEqual(describeActivity({ kind: 'retrying', toolCount: 0, retryAttempt: 2 }, undefined, en), {
    kind: 'retrying', label: 'Retrying · attempt 2',
  })
  assert.deepEqual(describeActivity(base('idle'), { id: 'x', name: 'bash', isError: true }, en), {
    kind: 'tool-failed', label: 'Tool failed · bash',
  })
})

test('activity copy exists in both locales with identical key sets', () => {
  const zhKeys = Object.keys(zhCN).sort()
  const enKeys = Object.keys(enUS).sort()
  assert.deepEqual(zhKeys, enKeys)
  const activityKeys = zhKeys.filter(key => key.startsWith('activity.'))
  assert.equal(activityKeys.length, 14)
})
