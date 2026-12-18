// Four semantic palettes and perceptual (OKLab) interpolation for mode transitions.
// OKLab keeps blends between green, blue, yellow and red saturated instead of muddy grey.
import type { MatrixMode, RainStream } from './types.ts'

export const PALETTE_ROLES = [
  'bgA', 'bgB', 'glow', 'grid',
  'rainDeep', 'rainMid', 'rainBright', 'rainHead',
  'text', 'textDim', 'hud', 'accent',
  'codeBg', 'panelBg', 'panelBorder', 'panelText', 'mask',
] as const

export type PaletteRole = typeof PALETTE_ROLES[number]
export type Palette = Readonly<Record<PaletteRole, string>>

/** Idle: resting or reply finished — deep emerald night with jade highlights. */
export const IDLE_PALETTE: Palette = {
  bgA: '#020D08',
  bgB: '#062015',
  glow: 'rgba(34,197,94,0.20)',
  grid: 'rgba(110,231,183,0.07)',
  rainDeep: '#0B5A3A',
  rainMid: '#10B981',
  rainBright: '#34D399',
  rainHead: '#D1FAE5',
  text: '#EAFFF4',
  textDim: '#A7D9C0',
  hud: '#6EE7B7',
  accent: '#34D399',
  codeBg: 'rgba(3,22,15,0.84)',
  panelBg: 'rgba(6,28,19,0.94)',
  panelBorder: 'rgba(110,231,183,0.45)',
  panelText: '#EAFFF4',
  mask: 'rgba(16,185,129,0)',
}

/** Active: the assistant is thinking, replying or calling tools — deep blue night with cyan highlights. */
export const ACTIVE_PALETTE: Palette = {
  bgA: '#02060D',
  bgB: '#061425',
  glow: 'rgba(30,144,255,0.22)',
  grid: 'rgba(125,211,252,0.06)',
  rainDeep: '#0B3F8C',
  rainMid: '#1E90FF',
  rainBright: '#38BDF8',
  rainHead: '#CFF6FF',
  text: '#EAF7FF',
  textDim: '#A6C3D8',
  hud: '#7DD3FC',
  accent: '#38BDF8',
  codeBg: 'rgba(3,16,29,0.82)',
  panelBg: 'rgba(8,22,40,0.94)',
  panelBorder: 'rgba(125,211,252,0.45)',
  panelText: '#EAF7FF',
  mask: 'rgba(2,6,13,0)',
}

/** Review: waiting on the user (approval, question) — yellow stage with a warm wash, calmer rain. */
export const REVIEW_PALETTE: Palette = {
  bgA: '#141003',
  bgB: '#2B2406',
  glow: 'rgba(250,204,21,0.20)',
  grid: 'rgba(253,224,71,0.08)',
  rainDeep: '#7A5D06',
  rainMid: '#EAB308',
  rainBright: '#FDE047',
  rainHead: '#FEF9C3',
  text: '#FFFCEB',
  textDim: '#E8D9A0',
  hud: '#FDE047',
  accent: '#FACC15',
  codeBg: 'rgba(32,26,4,0.84)',
  panelBg: 'rgba(28,22,4,0.95)',
  panelBorder: 'rgba(253,224,71,0.55)',
  panelText: '#FFFBEB',
  mask: 'rgba(250,204,21,0.26)',
}

/** Error: crimson stage, brighter and faster rain. */
export const ERROR_PALETTE: Palette = {
  bgA: '#130305',
  bgB: '#26060B',
  glow: 'rgba(255,44,68,0.20)',
  grid: 'rgba(255,93,112,0.07)',
  rainDeep: '#7C1222',
  rainMid: '#E0243D',
  rainBright: '#FF4258',
  rainHead: '#FFD7DD',
  text: '#FFF1F2',
  textDim: '#F3C7CC',
  hud: '#FF5D70',
  accent: '#FF5D70',
  codeBg: 'rgba(36,6,11,0.92)',
  panelBg: 'rgba(24,4,8,0.96)',
  panelBorder: 'rgba(255,93,112,0.60)',
  panelText: '#FFF1F2',
  mask: 'rgba(255,44,68,0)',
}

export const PALETTES: Readonly<Record<MatrixMode, Palette>> = {
  idle: IDLE_PALETTE,
  active: ACTIVE_PALETTE,
  review: REVIEW_PALETTE,
  error: ERROR_PALETTE,
}

/** The four glyph brightness rows a rain stream paints into its sprite sheet. */
export interface RainTint {
  readonly deep: string
  readonly mid: string
  readonly bright: string
  readonly head: string
}

/** Reasoning rain: violet, distinct from the answer palette and from the yellow review stage. */
export const REASONING_TINT: RainTint = {
  deep: '#3B1E8A',
  mid: '#7C4DFF',
  bright: '#B794FF',
  head: '#F3E8FF',
}

/** Tool-call rain (tool name + raw arguments): amber/orange, distinct from answer rain. */
export const TOOL_TINT: RainTint = {
  deep: '#8A3B0C',
  mid: '#EA7317',
  bright: '#FBAA5C',
  head: '#FFF1DC',
}

/** Colours for one rain stream: answers follow the stage palette, the other streams keep their tint. */
export function streamTint(palette: Palette, stream: RainStream): RainTint {
  if (stream === 'reasoning') return REASONING_TINT
  if (stream === 'tool') return TOOL_TINT
  return {
    deep: palette.rainDeep,
    mid: palette.rainMid,
    bright: palette.rainBright,
    head: palette.rainHead,
  }
}

/** CSS custom property carrying each palette role on the stage root. */
export const PALETTE_CSS_VARS: Readonly<Record<PaletteRole, string>> = {
  bgA: '--tm-bg-a',
  bgB: '--tm-bg-b',
  glow: '--tm-glow',
  grid: '--tm-grid',
  rainDeep: '--tm-rain-deep',
  rainMid: '--tm-rain-mid',
  rainBright: '--tm-rain-bright',
  rainHead: '--tm-rain-head',
  text: '--tm-text',
  textDim: '--tm-text-dim',
  hud: '--tm-hud',
  accent: '--tm-accent',
  codeBg: '--tm-code-bg',
  panelBg: '--tm-panel-bg',
  panelBorder: '--tm-panel-border',
  panelText: '--tm-panel-text',
  mask: '--tm-mask',
}

/** Straight (non-premultiplied) sRGB channels in 0..1 plus alpha. */
export interface Rgba { readonly r: number; readonly g: number; readonly b: number; readonly a: number }

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value
}

/** Parse #rgb, #rrggbb, #rrggbbaa, rgb()/rgba() and the keyword `transparent`. */
export function parseColor(input: string): Rgba {
  const text = input.trim().toLowerCase()
  if (text === 'transparent') return { r: 0, g: 0, b: 0, a: 0 }
  if (text.startsWith('#')) {
    const hex = text.slice(1)
    if (hex.length === 3 || hex.length === 4) {
      const r = parseInt(hex.charAt(0) + hex.charAt(0), 16)
      const g = parseInt(hex.charAt(1) + hex.charAt(1), 16)
      const b = parseInt(hex.charAt(2) + hex.charAt(2), 16)
      const a = hex.length === 4 ? parseInt(hex.charAt(3) + hex.charAt(3), 16) / 255 : 1
      return { r: r / 255, g: g / 255, b: b / 255, a }
    }
    if (hex.length === 6 || hex.length === 8) {
      const r = parseInt(hex.slice(0, 2), 16)
      const g = parseInt(hex.slice(2, 4), 16)
      const b = parseInt(hex.slice(4, 6), 16)
      const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1
      return { r: r / 255, g: g / 255, b: b / 255, a }
    }
    return { r: 0, g: 0, b: 0, a: 1 }
  }
  const match = /^rgba?\(([^)]+)\)$/.exec(text)
  if (match !== null && match[1] !== undefined) {
    const parts = match[1].split(/[,/\s]+/).filter(part => part !== '').map(Number)
    const [r = 0, g = 0, b = 0, a = 1] = parts
    return { r: clamp01(r / 255), g: clamp01(g / 255), b: clamp01(b / 255), a: clamp01(a) }
  }
  return { r: 0, g: 0, b: 0, a: 1 }
}

function toLinear(channel: number): number {
  return channel <= 0.04045 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4)
}

function fromLinear(channel: number): number {
  const c = clamp01(channel)
  return c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055
}

/** Convert straight sRGB to OKLab. */
export function srgbToOklab(color: Rgba): readonly [number, number, number] {
  const r = toLinear(color.r)
  const g = toLinear(color.g)
  const b = toLinear(color.b)
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [
    0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
  ]
}

/** Convert OKLab back to straight sRGB (channels clamped into gamut). */
export function oklabToSrgb(lab: readonly [number, number, number], alpha: number): Rgba {
  const [L, A, B] = lab
  const l = Math.pow(L + 0.3963377774 * A + 0.2158037573 * B, 3)
  const m = Math.pow(L - 0.1055613458 * A - 0.0638541728 * B, 3)
  const s = Math.pow(L - 0.0894841775 * A - 1.2914855480 * B, 3)
  const r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s
  const g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s
  const b = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s
  return { r: fromLinear(r), g: fromLinear(g), b: fromLinear(b), a: clamp01(alpha) }
}

/** Serialize to a CSS colour string. */
export function formatColor(color: Rgba): string {
  const r = Math.round(clamp01(color.r) * 255)
  const g = Math.round(clamp01(color.g) * 255)
  const b = Math.round(clamp01(color.b) * 255)
  const a = Math.round(clamp01(color.a) * 1000) / 1000
  return a >= 1 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${a})`
}

/**
 * Perceptual mix of two CSS colours in OKLab. `t` is clamped to 0..1;
 * the endpoints are returned verbatim so a fully-settled state is exact.
 */
export function mixColor(from: string, to: string, t: number): string {
  if (!(t > 0)) return from
  if (t >= 1) return to
  const a = srgbToOklab(parseColor(from))
  const b = srgbToOklab(parseColor(to))
  const lab: readonly [number, number, number] = [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ]
  const alphaA = parseColor(from).a
  const alphaB = parseColor(to).a
  return formatColor(oklabToSrgb(lab, alphaA + (alphaB - alphaA) * t))
}

/** Mix two palettes role by role. */
export function mixPalette(from: Palette, to: Palette, t: number): Palette {
  if (!(t > 0)) return from
  if (t >= 1) return to
  const out = {} as Record<PaletteRole, string>
  for (const role of PALETTE_ROLES) out[role] = mixColor(from[role], to[role], t)
  return out
}

/** Write a palette to the stage root's CSS custom properties. */
export function writePaletteToStyle(style: { setProperty(name: string, value: string): void }, palette: Palette): void {
  for (const role of PALETTE_ROLES) style.setProperty(PALETTE_CSS_VARS[role], palette[role])
}

const PRIMARY_COLOR = /^#[0-9a-fA-F]{6}$/

/**
 * Re-hue a built-in palette around a new primary colour (the rainMid role).
 * Every other role keeps its OKLab lightness and alpha; its chroma vector is rotated from the
 * built-in primary's hue to `primary`'s hue and rescaled to the new primary's chroma. This keeps
 * darkness/brightness structure (deep→mid→bright→head, dark stage, pale text) intact for any hue.
 * A primary equal to the built-in rainMid returns the built-in palette object itself.
 */
export function recolorPalette(base: Palette, primary: string): Palette {
  if (!PRIMARY_COLOR.test(primary)) return base
  const next = primary.toUpperCase()
  if (next === base.rainMid.toUpperCase()) return base
  const baseLab = srgbToOklab(parseColor(base.rainMid))
  const nextLab = srgbToOklab(parseColor(next))
  const baseChroma = Math.hypot(baseLab[1], baseLab[2])
  const nextChroma = Math.hypot(nextLab[1], nextLab[2])
  // Rotate the chroma vector by the hue difference and scale it to the requested chroma.
  const delta = Math.atan2(nextLab[2], nextLab[1]) - Math.atan2(baseLab[2], baseLab[1])
  const cos = Math.cos(delta)
  const sin = Math.sin(delta)
  const scale = baseChroma > 1e-4 ? nextChroma / baseChroma : 0
  const out = {} as Record<PaletteRole, string>
  for (const role of PALETTE_ROLES) {
    if (role === 'rainMid') {
      out[role] = next
      continue
    }
    const rgba = parseColor(base[role])
    const lab = srgbToOklab(rgba)
    const a = (lab[1] * cos - lab[2] * sin) * scale
    const b = (lab[1] * sin + lab[2] * cos) * scale
    out[role] = formatColor(oklabToSrgb([lab[0], a, b], rgba.a))
  }
  return out
}

/** Build the four stage palettes from the configured primary colours; defaults map to built-in palettes. */
export function palettesFromColors(colors: Readonly<Record<MatrixMode, string>>): Readonly<Record<MatrixMode, Palette>> {
  const idle = recolorPalette(IDLE_PALETTE, colors.idle)
  const active = recolorPalette(ACTIVE_PALETTE, colors.active)
  const review = recolorPalette(REVIEW_PALETTE, colors.review)
  const error = recolorPalette(ERROR_PALETTE, colors.error)
  if (idle === IDLE_PALETTE && active === ACTIVE_PALETTE && review === REVIEW_PALETTE && error === ERROR_PALETTE) return PALETTES
  return { idle, active, review, error }
}
