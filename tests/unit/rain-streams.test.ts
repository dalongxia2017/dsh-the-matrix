import { test } from 'node:test'
import assert from 'node:assert/strict'
import { RainEngine } from '../../src/client/engine/RainEngine.ts'
import { MODE_RAIN } from '../../src/shared/motion.ts'
import {
  PALETTES,
  REASONING_TINT,
  TOOL_TINT,
  streamTint,
  type RainTint,
} from '../../src/shared/palette.ts'
import {
  assistantReasoningText,
  collectRainSources,
  rainSourceId,
  rainTextDelta,
  toolCallText,
} from '../../src/shared/rainSources.ts'
import {
  RAIN_STREAMS,
  type MatrixMode,
  type RainStream,
  type RawChatNode,
  type RawNodeLookup,
} from '../../src/shared/types.ts'

function lookup(nodes: Record<string, RawChatNode>): RawNodeLookup {
  return key => nodes[key]
}

function trap<T extends Record<string, unknown>>(target: T, keys: readonly string[]): T {
  for (const key of keys) {
    Object.defineProperty(target, key, {
      enumerable: true,
      get() {
        throw new Error(`rain extraction must not read ${key}`)
      },
    })
  }
  return target
}

test('assistantReasoningText reads only reasoning blocks', () => {
  const node: RawChatNode = {
    kind: 'assistant-step',
    data: {
      status: 'running',
      blocks: [
        { kind: 'reasoning', text: '先想一下' },
        { kind: 'text', text: '答案' },
        { kind: 'reasoning', text: '再检查' },
        { kind: 'tool-call', callId: 'c1', name: 'bash', argsRaw: '{"cmd":"ls"}' },
        { kind: 'image' },
      ],
    },
  }
  assert.equal(assistantReasoningText(node), '先想一下再检查')
  assert.equal(assistantReasoningText({ kind: 'assistant-step', data: { blocks: [] } }), '')
  assert.equal(assistantReasoningText({ kind: 'assistant-step' }), '')
})

test('toolCallText keeps invocation name and raw arguments, never results or payloads', () => {
  assert.equal(toolCallText({ kind: 'tool-call', data: { root: trap({ phase: 'preparing', name: 'read_file', args: {} }, ['args']) } }), 'read_file')
  assert.equal(
    toolCallText({
      kind: 'tool-call',
      data: { root: trap({ phase: 'start', name: 'run', argsRaw: '{"cmd":"ls"}', args: {} }, ['args']) },
    }),
    'run{"cmd":"ls"}',
  )
  const result: RawChatNode = {
    kind: 'tool-call',
    data: {
      root: trap({
        kind: 'tool-result',
        name: 'run',
        call: { name: 'run', argsRaw: '{"cmd":"ls"}' },
        content: 'SECRET OUTPUT',
        error: { message: 'SECRET ERROR' },
        args: { secret: true },
      }, ['content', 'error', 'args']),
    },
  }
  const text = toolCallText(result)
  assert.equal(text, 'run{"cmd":"ls"}')
  assert.ok(!text.includes('SECRET'))
  assert.equal(toolCallText({ kind: 'tool-call', data: { root: { kind: 'tool-result', name: 'orphan', call: null } } }), 'orphan')
  assert.equal(toolCallText({ kind: 'assistant-step', data: { root: { phase: 'start', name: 'x' } } }), '')
  assert.equal(toolCallText({ kind: 'tool-call' }), '')
  assert.equal(toolCallText({ kind: 'tool-call', data: { root: null } }), '')
})

test('toolCallText walks nested subCalls in order and terminates on cycles', () => {
  const shared: Record<string, unknown> = {
    kind: 'tool-result',
    name: 'innerA',
    call: { name: 'innerA', argsRaw: '{}' },
    content: 'SECRET',
    subCalls: [] as unknown[],
  }
  const innerA: Record<string, unknown> = { phase: 'start', name: 'innerA', argsRaw: '{}', subCalls: [shared] }
  const innerB: Record<string, unknown> = { phase: 'preparing', name: 'innerB' }
  const root: Record<string, unknown> = {
    phase: 'start',
    name: 'outer',
    argsRaw: '{"a":1}',
    subCalls: [innerA, innerB],
    content: 'SECRET ROOT',
  }
  shared.subCalls = [root, shared]
  const text = toolCallText({ kind: 'tool-call', data: { root } })
  assert.equal(text, 'outer{"a":1}\ninnerA{}\ninnerA{}\ninnerB')
  assert.ok(!text.includes('SECRET'))
})

test('collectRainSources emits answer, reasoning and tool streams in order with live flags', () => {
  const nodes: Record<string, RawChatNode> = {
    a: {
      kind: 'assistant-step',
      data: {
        status: 'running',
        blocks: [
          { kind: 'reasoning', text: '先想' },
          { kind: 'text', text: '答案' },
          { kind: 'tool-call', callId: 'x', name: 'ignored', argsRaw: '{}' },
        ],
      },
    },
    tool: { kind: 'tool-call', data: { root: { phase: 'start', name: 'bash', argsRaw: '{"cmd":"ls"}' } } },
    hidden: { kind: 'assistant-step', visibility: 'hidden', data: { status: 'running', blocks: [{ kind: 'text', text: '隐藏' }] } },
    empty: { kind: 'assistant-step', data: { status: 'settled', blocks: [{ kind: 'reasoning', text: '' }, { kind: 'text', text: '' }] } },
    idle: {
      kind: 'assistant-step',
      data: {
        status: 'settled',
        blocks: [{ kind: 'text', text: '完成' }, { kind: 'reasoning', text: '理由' }],
      },
    },
    tool2: {
      kind: 'tool-call',
      data: { root: { kind: 'tool-result', name: 'grep', call: { name: 'grep', argsRaw: '{"q":"x"}' }, content: 'SECRET' } },
    },
  }
  const getNode = lookup(nodes)
  const sources = collectRainSources(['a', 'tool', 'hidden', 'empty', 'idle', 'tool2', 'missing'], getNode, false, false)
  assert.deepEqual(sources, [
    { id: 'text:a', stream: 'text', text: '答案', live: true },
    { id: 'reasoning:a', stream: 'reasoning', text: '先想', live: true },
    { id: 'tool:tool', stream: 'tool', text: 'bash{"cmd":"ls"}', live: true },
    { id: 'text:idle', stream: 'text', text: '完成', live: false },
    { id: 'reasoning:idle', stream: 'reasoning', text: '理由', live: false },
    { id: 'tool:tool2', stream: 'tool', text: 'grep{"q":"x"}', live: false },
  ])
  assert.equal(rainSourceId('a', 'reasoning'), 'reasoning:a')

  const streamed = collectRainSources(['idle', 'tool2'], getNode, true, false)
  assert.deepEqual(streamed.map(source => [source.id, source.live]), [['text:idle', true], ['reasoning:idle', true], ['tool:tool2', true]])
  const busySession = collectRainSources(['idle', 'tool2'], getNode, false, true)
  assert.deepEqual(busySession.map(source => [source.id, source.live]), [['text:idle', false], ['reasoning:idle', false], ['tool:tool2', true]])
  assert.deepEqual(collectRainSources(['missing', 'hidden', 'empty'], getNode, false, false), [])
})

test('rainTextDelta feeds only appended characters and ignores truncation', () => {
  assert.equal(rainTextDelta('abc', 'abc'), null)
  assert.equal(rainTextDelta('abc', 'abcdef'), 'def')
  assert.equal(rainTextDelta('', 'hello'), 'hello')
  assert.equal(rainTextDelta('abcdef', 'abc'), null)
  assert.equal(rainTextDelta('abc', ''), null)
  assert.equal(rainTextDelta('abc', 'abX'), 'abX')
})

test('streamTint keeps answer text in the stage palette and gives reasoning violet and tool amber', () => {
  const modes: readonly MatrixMode[] = ['idle', 'active', 'review', 'error']
  const mids = new Set<string>()
  for (const mode of modes) {
    const palette = PALETTES[mode]
    mids.add(palette.rainMid)
    const answer: RainTint = streamTint(palette, 'text')
    assert.deepEqual(answer, { deep: palette.rainDeep, mid: palette.rainMid, bright: palette.rainBright, head: palette.rainHead })
    assert.deepEqual(streamTint(palette, 'reasoning'), REASONING_TINT)
    assert.deepEqual(streamTint(palette, 'tool'), TOOL_TINT)
  }
  mids.add(REASONING_TINT.mid)
  mids.add(TOOL_TINT.mid)
  assert.equal(mids.size, 6)
  for (const tint of [REASONING_TINT, TOOL_TINT]) {
    for (const color of [tint.deep, tint.mid, tint.bright, tint.head]) assert.match(color, /^#[0-9A-F]{6}$/i)
  }
})

function makeEngine(): RainEngine {
  const canvas = { width: 0, height: 0, getContext: () => null } as unknown as HTMLCanvasElement
  const engine = new RainEngine(canvas)
  engine.configure({ densityScale: 1, speedScale: 1, tier: 'high', glowOn: false })
  engine.setParams(MODE_RAIN.idle)
  engine.setAppearance(PALETTES.idle, PALETTES.idle, 1)
  engine.resize(1280, 720)
  return engine
}

function visibleChars(text: string): string {
  return Array.from(text).filter((ch) => {
    const code = ch.codePointAt(0) ?? 0
    return !/\s/u.test(ch) && code >= 0x20 && code !== 0x7f
  }).join('')
}

function countChars(text: string): Map<string, number> {
  const counts = new Map<string, number>()
  for (const ch of text) counts.set(ch, (counts.get(ch) ?? 0) + 1)
  return counts
}

function assertSubMultiset(remaining: string, budget: Map<string, number>, label: string): void {
  for (const [ch, n] of countChars(remaining)) {
    const allowed = budget.get(ch) ?? 0
    assert.ok(n <= allowed, `${label}: "${ch}" appears ${n} times in the rain but only ${allowed} times in its source stream`)
  }
}

test('answer, reasoning and tool streams fall independently and each character falls exactly once', () => {
  const engine = makeEngine()
  const inputs: Record<RainStream, string> = {
    text: 'The Matrix answer 答案',
    reasoning: '先思考 再回答',
    tool: 'bash{"cmd":"ls -la"}',
  }
  const budgets: Record<RainStream, Map<string, number>> = {
    text: countChars(visibleChars(inputs.text)),
    reasoning: countChars(visibleChars(inputs.reasoning)),
    tool: countChars(visibleChars(inputs.tool)),
  }
  const expected: Record<RainStream, string> = {
    text: visibleChars(inputs.text),
    reasoning: visibleChars(inputs.reasoning),
    tool: visibleChars(inputs.tool),
  }
  engine.emitText(inputs.text)
  engine.emitText(inputs.reasoning, 'reasoning')
  engine.emitText(inputs.tool, 'tool')
  assert.deepEqual(engine.remainingStreams(), expected)
  for (const stream of RAIN_STREAMS) assert.equal(engine.remainingText(stream), expected[stream])

  let now = 1000
  engine.step(0.016, now)
  engine.pulse(now)
  assert.deepEqual(engine.remainingStreams(), expected)
  const previous: Record<RainStream, number> = { text: expected.text.length, reasoning: expected.reasoning.length, tool: expected.tool.length }
  let steps = 0
  let total = Infinity
  while (steps < 6000 && total > 0) {
    now += 100
    engine.step(0.1, now)
    steps += 1
    const remaining = engine.remainingStreams()
    total = 0
    for (const stream of RAIN_STREAMS) {
      assertSubMultiset(remaining[stream], budgets[stream], `step ${steps} ${stream}`)
      assert.ok(remaining[stream].length <= previous[stream], `step ${steps} ${stream}: characters that already fell came back`)
      previous[stream] = remaining[stream].length
      total += remaining[stream].length
    }
  }
  assert.equal(total, 0)
  assert.ok(steps < 6000, 'all three streams should have fallen off the bottom within the simulated time')
  assert.deepEqual(engine.remainingStreams(), { text: '', reasoning: '', tool: '' })

  engine.emitText('新想法', 'reasoning')
  assert.deepEqual(engine.remainingStreams(), { text: '', reasoning: '新想法', tool: '' })
  engine.dispose()
  assert.deepEqual(engine.remainingStreams(), { text: '', reasoning: '', tool: '' })
})
