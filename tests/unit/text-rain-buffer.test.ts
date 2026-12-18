import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  RAIN_TEXT_MAX_CHARS, RAIN_TEXT_MAX_UNIQUE, TextRainBuffer,
} from '../../src/client/engine/TextRainBuffer.ts'

test('an empty buffer yields nothing, so the rain canvas stays blank before any LLM output', () => {
  const buffer = new TextRainBuffer()
  assert.equal(buffer.length, 0)
  assert.equal(buffer.take(10), null)
  assert.equal(buffer.at(0), undefined)
  assert.equal(buffer.indexOf('字'), undefined)
  assert.deepEqual(buffer.uniqueChars, [])
  assert.equal(buffer.version, 0)
})

test('push keeps only visible characters (no whitespace or control characters)', () => {
  const buffer = new TextRainBuffer()
  buffer.push(' 你好\n世界\t!\r\u0000\u007f ')
  assert.equal(buffer.length, 5)
  assert.deepEqual(buffer.take(5), ['你', '好', '世', '界', '!'])
  assert.deepEqual(buffer.uniqueChars, ['你', '好', '世', '界', '!'])
})

test('version bumps only when a new distinct glyph is added', () => {
  const buffer = new TextRainBuffer()
  assert.equal(buffer.push('雨中'), true)
  assert.equal(buffer.version, 2)
  assert.equal(buffer.push('中雨'), false)
  assert.equal(buffer.version, 2)
  assert.equal(buffer.length, 4)
  assert.equal(buffer.indexOf('雨'), 0)
  assert.equal(buffer.indexOf('中'), 1)
  assert.equal(buffer.indexOf('雪'), undefined)
})

test('take hands out characters in arrival order and removes them — nothing falls twice', () => {
  const buffer = new TextRainBuffer()
  buffer.push('ABCDE')
  assert.deepEqual(buffer.take(3), ['A', 'B', 'C'])
  assert.equal(buffer.length, 2)
  // Only the remaining characters come back; a shorter array than requested, never a wrap.
  assert.deepEqual(buffer.take(4), ['D', 'E'])
  assert.equal(buffer.length, 0)
  assert.equal(buffer.take(1), null)
  assert.equal(buffer.at(0), undefined)
  // New text starts a fresh queue; invalid counts consume nothing.
  buffer.push('FG')
  assert.equal(buffer.take(0), null)
  assert.equal(buffer.take(-2), null)
  assert.equal(buffer.length, 2)
  assert.deepEqual(buffer.take(2), ['F', 'G'])
  assert.equal(buffer.take(2), null)
})

test('taken characters stay indexed for sprites in flight but never return to the queue', () => {
  const buffer = new TextRainBuffer()
  buffer.push('雨雨雨')
  assert.equal(buffer.version, 1)
  assert.deepEqual(buffer.take(2), ['雨', '雨'])
  // The glyph stays resolvable for drops that are still falling with it.
  assert.equal(buffer.indexOf('雨'), 0)
  assert.deepEqual(buffer.uniqueChars, ['雨'])
  assert.equal(buffer.version, 1)
  // The remaining occurrence is handed out once, then the queue is empty for good.
  assert.deepEqual(buffer.take(5), ['雨'])
  assert.equal(buffer.take(1), null)
  assert.equal(buffer.length, 0)
  // A new distinct glyph still bumps the version after the queue emptied.
  assert.equal(buffer.push('雷'), true)
  assert.equal(buffer.version, 2)
  assert.deepEqual(buffer.take(1), ['雷'])
})

test('at() addresses only the pending queue and wraps positions for the still frame', () => {
  const buffer = new TextRainBuffer()
  buffer.push('123')
  assert.equal(buffer.at(0), '1')
  assert.equal(buffer.at(3), '1')
  assert.equal(buffer.at(4), '2')
  assert.equal(buffer.at(-1), '3')
  assert.equal(buffer.at(10), '2')
  assert.deepEqual(buffer.take(1), ['1'])
  assert.equal(buffer.at(0), '2')
  assert.equal(buffer.at(-1), '3')
})

test('distinct glyphs stop growing at the atlas cap', () => {
  const buffer = new TextRainBuffer()
  const many: string[] = []
  for (let i = 0; i < RAIN_TEXT_MAX_UNIQUE; i += 1) many.push(String.fromCodePoint(0x4e00 + i))
  buffer.push(many.join(''))
  assert.equal(buffer.uniqueChars.length, RAIN_TEXT_MAX_UNIQUE)
  const versionAtCap = buffer.version
  buffer.push(String.fromCodePoint(0x4e00 + RAIN_TEXT_MAX_UNIQUE))
  assert.equal(buffer.uniqueChars.length, RAIN_TEXT_MAX_UNIQUE)
  assert.equal(buffer.version, versionAtCap)
  assert.equal(buffer.indexOf(String.fromCodePoint(0x4e00 + RAIN_TEXT_MAX_UNIQUE)), undefined)
  // The extra character is still pending in the queue, it just has no painted sprite.
  assert.equal(buffer.at(RAIN_TEXT_MAX_UNIQUE), String.fromCodePoint(0x4e00 + RAIN_TEXT_MAX_UNIQUE))
})

test('pending characters beyond the cap evict the oldest ones without breaking take()', () => {
  const buffer = new TextRainBuffer()
  const total = RAIN_TEXT_MAX_CHARS + 10
  const text: string[] = []
  for (let i = 0; i < total; i += 1) {
    // cycle through a small alphabet so the unique cap is never the limiting factor
    text.push(String.fromCharCode(0x41 + (i % 26)))
  }
  buffer.push(text.join(''))
  assert.equal(buffer.length, RAIN_TEXT_MAX_CHARS)
  const expected = (index: number): string => String.fromCharCode(0x41 + ((10 + index) % 26))
  assert.equal(buffer.at(0), expected(0))
  assert.equal(buffer.at(RAIN_TEXT_MAX_CHARS - 1), expected(RAIN_TEXT_MAX_CHARS - 1))
  const taken = buffer.take(5)
  assert.ok(taken !== null)
  assert.deepEqual([...taken], [expected(0), expected(1), expected(2), expected(3), expected(4)])
  assert.equal(buffer.length, RAIN_TEXT_MAX_CHARS - 5)
  assert.equal(buffer.at(0), expected(5))
})

test('pending() returns a snapshot of the queue without consuming it', () => {
  const buffer = new TextRainBuffer()
  buffer.push('甲乙丙')
  const snapshot = buffer.pending()
  assert.deepEqual([...snapshot], ['甲', '乙', '丙'])
  assert.equal(buffer.length, 3)
  buffer.take(1)
  buffer.push('丁')
  assert.deepEqual([...snapshot], ['甲', '乙', '丙'])
  assert.deepEqual([...buffer.pending()], ['乙', '丙', '丁'])
})

test('clear resets the buffer completely', () => {
  const buffer = new TextRainBuffer()
  buffer.push('矩阵')
  buffer.clear()
  assert.equal(buffer.length, 0)
  assert.equal(buffer.take(2), null)
  assert.equal(buffer.at(0), undefined)
  assert.equal(buffer.version, 0)
  assert.deepEqual(buffer.uniqueChars, [])
  assert.equal(buffer.indexOf('矩'), undefined)
  // usable again after a clear
  buffer.push('雨')
  assert.deepEqual(buffer.take(1), ['雨'])
})
