// Pre-rendered glyph sprite sheets.
// Every glyph is painted once into an offscreen canvas (per stream tint row) and blitted with
// drawImage afterwards — the hot loop never calls fillText or touches shadowBlur.
// The paint set is exclusively the model's own output characters: there are no decorative
// glyphs, so with no model output there is nothing to paint and the rain stays empty.
import type { RainTint } from '../../shared/palette.ts'

export const RAIN_FONT_FAMILY = '"JetBrains Mono","Cascadia Mono",Consolas,"Microsoft YaHei UI","Noto Sans Mono CJK SC",monospace'

/** How many distinct glyphs one text sprite sheet holds; long texts use several chunks. */
export const CONTENT_CHUNK_GLYPHS = 128

/** Brightness row of a glyph cell: 0..3 main (deep, mid, bright, head), 4..5 far (deep, mid). */
export type VariantRow = 0 | 1 | 2 | 3 | 4 | 5

/** Choose the brightness row of a glyph cell. `cellIndex` 0 is the head (brightest). */
export function variantRow(far: boolean, cellIndex: number, trailLen: number): VariantRow {
  if (far) {
    if (cellIndex === 0 || cellIndex < Math.max(2, trailLen * 0.4)) return 5
    return 4
  }
  if (cellIndex === 0) return 3
  if (cellIndex <= 2) return 2
  if (cellIndex < trailLen * 0.55) return 1
  return 0
}

export interface AtlasOptions {
  readonly cellW: number
  readonly cellH: number
  readonly fontSize: number
  readonly dpr: number
  /** Bake a soft glow behind the head row. */
  readonly glow: boolean
  readonly fontFamily?: string
}

export interface SpriteSheet {
  readonly canvas: HTMLCanvasElement
  readonly glyphCount: number
  readonly slotW: number
  readonly slotH: number
  /** Padding around each cell in CSS px (room for the baked glow). */
  readonly padCss: number
  readonly rows: number
}

export function makeCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.ceil(width))
  canvas.height = Math.max(1, Math.ceil(height))
  return canvas
}

function paintSheet(
  glyphs: readonly string[],
  colors: readonly string[],
  glowRows: ReadonlySet<number>,
  options: AtlasOptions,
): SpriteSheet {
  const dpr = options.dpr
  const padCss = 6
  const padDev = Math.ceil(padCss * dpr)
  const cellWDev = Math.round(options.cellW * dpr)
  const cellHDev = Math.round(options.cellH * dpr)
  const slotW = cellWDev + padDev * 2
  const slotH = cellHDev + padDev * 2
  const rows = colors.length
  const glyphCount = Math.max(1, glyphs.length)
  const canvas = makeCanvas(slotW * glyphCount, slotH * rows)
  const ctx = canvas.getContext('2d')
  if (ctx !== null) {
    const family = options.fontFamily ?? RAIN_FONT_FAMILY
    ctx.font = `700 ${Math.round(options.fontSize * dpr)}px ${family}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (let row = 0; row < rows; row += 1) {
      const color = colors[row] ?? '#ffffff'
      ctx.fillStyle = color
      if (options.glow && glowRows.has(row)) {
        ctx.shadowColor = color
        ctx.shadowBlur = 9 * dpr
      } else {
        ctx.shadowBlur = 0
        ctx.shadowColor = 'transparent'
      }
      for (let g = 0; g < glyphs.length; g += 1) {
        const glyph = glyphs[g]
        if (glyph === undefined) continue
        ctx.fillText(glyph, g * slotW + padDev + cellWDev / 2, row * slotH + padDev + cellHDev / 2 + dpr * 0.5)
      }
    }
  }
  return { canvas, glyphCount, slotW, slotH, padCss, rows }
}

/**
 * Text sheet for one chunk of distinct model-output characters (4 rows: deep/mid/bright/head).
 * Far-layer rows 4/5 reuse the deep/mid rows. Null when the chunk is empty.
 */
export function buildContentSheet(tint: RainTint, chars: readonly string[], options: AtlasOptions): SpriteSheet | null {
  if (chars.length === 0) return null
  return paintSheet(
    chars,
    [tint.deep, tint.mid, tint.bright, tint.head],
    new Set([3]),
    options,
  )
}
