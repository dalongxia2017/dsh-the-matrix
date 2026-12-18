import { test } from 'node:test'
import assert from 'node:assert/strict'
import { RainEngine } from '../../src/client/engine/RainEngine.ts'
import { MODE_RAIN } from '../../src/shared/motion.ts'
import { IDLE_PALETTE } from '../../src/shared/palette.ts'

// The engine only needs a 2D context inside draw(); a null context lets the simulation
// (population, consumption, movement, respawn) run headless so the one-shot text budget can
// be checked over thousands of frames.
function makeEngine(): RainEngine {
  const canvas = { width: 0, height: 0, getContext: () => null } as unknown as HTMLCanvasElement
  const engine = new RainEngine(canvas)
  engine.configure({ densityScale: 1, speedScale: 1, tier: 'high', glowOn: false })
  engine.setParams(MODE_RAIN.idle)
  engine.setAppearance(IDLE_PALETTE, IDLE_PALETTE, 1)
  engine.resize(1280, 720)
  return engine
}

function countChars(text: string): Map<string, number> {
  const counts = new Map<string, number>()
  for (const ch of text) counts.set(ch, (counts.get(ch) ?? 0) + 1)
  return counts
}

function assertSubMultiset(remaining: string, budget: Map<string, number>, label: string): void {
  for (const [ch, n] of countChars(remaining)) {
    const allowed = budget.get(ch) ?? 0
    assert.ok(n <= allowed, `${label}: "${ch}" appears ${n} times in the rain but only ${allowed} times in the LLM text`)
  }
}

test('every character of the LLM text falls exactly once and the stage is blank afterwards', () => {
  const engine = makeEngine()
  const line = 'The Matrix rain spells the model output exactly once: 每 个 字 只 落 一 次。'
  const source = line.repeat(80)
  const visible = Array.from(source).filter(ch => !/\s/u.test(ch)).join('')
  const budget = countChars(visible)

  engine.emitText(source)
  assert.equal(engine.remainingText(), visible)

  let now = 1000
  engine.step(0.016, now)
  // Drops took a prefix in arrival order, the rest is still queued: nothing lost, nothing duplicated.
  assert.equal(engine.remainingText(), visible)

  // A streaming pulse draws from the same one-shot queue and must not duplicate characters either.
  engine.pulse(now)
  const afterPulse = engine.remainingText()
  assert.equal(Array.from(afterPulse).length, Array.from(visible).length)
  assertSubMultiset(afterPulse, budget, 'after pulse')

  let previous = afterPulse.length
  let steps = 0
  while (engine.remainingText().length > 0 && steps < 4000) {
    now += 100
    engine.step(0.1, now)
    steps += 1
    const remaining = engine.remainingText()
    assertSubMultiset(remaining, budget, `step ${steps}`)
    assert.ok(remaining.length <= previous, `step ${steps}: characters that already fell came back into the rain`)
    previous = remaining.length
  }
  assert.equal(engine.remainingText(), '')
  assert.ok(steps < 4000, 'the whole text should have fallen off the bottom within the simulated time')

  // Text arriving after the queue drained is picked up by empty drops and again handed out once.
  engine.emitText('新的一批文字')
  engine.step(0.016, now + 16)
  assert.equal(engine.remainingText(), '新的一批文字')
  let freshSteps = 0
  while (engine.remainingText().length > 0 && freshSteps < 4000) {
    now += 100
    engine.step(0.1, now)
    freshSteps += 1
  }
  assert.equal(engine.remainingText(), '')
  assert.equal(engine.remainingText().length, 0)

  // A still frame on an empty engine stays blank and does not throw without queued text.
  engine.renderStill()
  assert.equal(engine.remainingText(), '')
  engine.dispose()
})
