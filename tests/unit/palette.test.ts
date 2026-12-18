import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  ACTIVE_PALETTE, ERROR_PALETTE, IDLE_PALETTE, PALETTES, PALETTE_CSS_VARS, PALETTE_ROLES, REVIEW_PALETTE,
  formatColor, mixColor, mixPalette, oklabToSrgb, parseColor, srgbToOklab, writePaletteToStyle,
} from '../../src/shared/palette.ts'

test('parseColor understands hex, short hex, rgb()/rgba() and transparent', () => {
  const blue = parseColor('#1E90FF')
  assert.equal(Math.round(blue.r * 255), 30)
  assert.equal(Math.round(blue.g * 255), 144)
  assert.equal(Math.round(blue.b * 255), 255)
  assert.equal(blue.a, 1)
  assert.deepEqual(parseColor('#fff'), { r: 1, g: 1, b: 1, a: 1 })
  const glow = parseColor('rgba(255, 138, 30, 0.20)')
  assert.equal(Math.round(glow.r * 255), 255)
  assert.equal(glow.a, 0.2)
  assert.deepEqual(parseColor('transparent'), { r: 0, g: 0, b: 0, a: 0 })
})

test('OKLab round-trips sRGB colours within one 8-bit step', () => {
  for (const hex of ['#38BDF8', '#34D399', '#FDE047', '#FF4258', '#EAFFF4', '#0B3F8C']) {
    const original = parseColor(hex)
    const back = oklabToSrgb(srgbToOklab(original), 1)
    for (const channel of ['r', 'g', 'b'] as const) {
      assert.ok(Math.abs(back[channel] - original[channel]) * 255 < 1.5, `${hex} ${channel} drifted`)
    }
  }
})

test('mixColor returns endpoints verbatim and produces a healthy in-between hue', () => {
  assert.equal(mixColor('#02060D', '#180C03', 0), '#02060D')
  assert.equal(mixColor('#02060D', '#180C03', 1), '#180C03')
  assert.equal(mixColor('#02060D', '#180C03', 9), '#180C03')
  const mid = parseColor(mixColor('#02060D', '#180C03', 0.5))
  const a = parseColor('#02060D')
  const b = parseColor('#180C03')
  assert.ok(mid.r > a.r && mid.r < b.r)
  assert.ok(mid.a === 1)
})

test('palettes cover every role and write CSS custom properties', () => {
  for (const palette of [IDLE_PALETTE, ACTIVE_PALETTE, REVIEW_PALETTE, ERROR_PALETTE]) {
    for (const role of PALETTE_ROLES) {
      assert.equal(typeof palette[role], 'string')
      assert.notEqual(palette[role], '')
    }
  }
  assert.equal(mixPalette(IDLE_PALETTE, ACTIVE_PALETTE, 0), IDLE_PALETTE)
  assert.equal(mixPalette(IDLE_PALETTE, ACTIVE_PALETTE, 1), ACTIVE_PALETTE)
  const written: Record<string, string> = {}
  writePaletteToStyle({ setProperty: (name, value) => { written[name] = value } }, ERROR_PALETTE)
  for (const role of PALETTE_ROLES) {
    assert.equal(written[PALETTE_CSS_VARS[role]], ERROR_PALETTE[role])
  }
  assert.equal(PALETTES.error, ERROR_PALETTE)
})

test('semantic hues: idle green, active blue, review yellow, error red', () => {
  const hue = (hex: string): { r: number; g: number; b: number } => parseColor(hex)
  const idle = hue(IDLE_PALETTE.rainBright)
  assert.ok(idle.g > idle.r && idle.g > idle.b, 'idle bright rain must read green')
  const idleBg = hue(IDLE_PALETTE.bgB)
  assert.ok(idleBg.g > idleBg.r && idleBg.g > idleBg.b, 'idle stage background must be deep green')

  const active = hue(ACTIVE_PALETTE.rainBright)
  assert.ok(active.b > active.g && active.g > active.r, 'active bright rain must stay the original cyan-blue')
  const activeBg = hue(ACTIVE_PALETTE.bgB)
  assert.ok(activeBg.b > activeBg.g && activeBg.b > activeBg.r, 'active stage background must be deep blue')

  const review = hue(REVIEW_PALETTE.rainBright)
  assert.ok(review.r > 0.9 && review.g > 0.8 && review.b < 0.45, 'review bright rain must read yellow, not orange')
  assert.ok(review.r >= review.g, 'yellow keeps red at least as strong as green')

  const error = hue(ERROR_PALETTE.rainBright)
  assert.ok(error.r > error.g && error.r > error.b, 'error bright rain must read red')
  assert.equal(PALETTES.idle, IDLE_PALETTE)
  assert.equal(PALETTES.active, ACTIVE_PALETTE)
  assert.equal(PALETTES.review, REVIEW_PALETTE)
})

test('formatColor serializes opaque and translucent colours', () => {
  assert.equal(formatColor({ r: 1, g: 0.5, b: 0, a: 1 }), 'rgb(255,128,0)')
  assert.equal(formatColor({ r: 0, g: 0, b: 0, a: 0.25 }), 'rgba(0,0,0,0.25)')
})
