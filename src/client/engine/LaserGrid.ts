// Phigros-style curved neon lattice for the stage background.
//
// Pure deterministic geometry plus a thin Canvas2D renderer. The rain engine calls
// `drawLaserGrid` once per frame *before* the rain so the lattice sits underneath
// everything else on the same additive layer. Colours follow the semantic palette through
// `mixColor`, exactly like the rain, so idle/active/review/error transitions carry the
// lattice along instead of flashing a foreign hue.
//
// Layout: a square grid of world lines projected through a focal length, with three travelling
// waves and a gentle lens term displacing the sheet along the view axis. The sheet is always
// generated past the viewport edges so warping never exposes a border on phones, desktops or
// short landscape windows. Nothing here touches React or the DOM; node sprites are the only
// lazily created bitmaps and are cached per colour.

import { mixColor, parseColor, type Palette } from '../../shared/palette.ts'

export const LASER_GRID = {
  /** World-space spacing between neighbouring lines, in viewport heights. */
  spacing: 0.09,
  /** Perspective focal length: smaller values magnify the near folds more strongly. */
  focal: 1.55,
  /** Travelling wave along columns, rows and diagonals that gently bends the sheet. */
  waveXAmp: 0.18,
  waveXK: 2.7,
  waveXSpeed: 0.42,
  waveYAmp: 0.14,
  waveYK: 4.6,
  waveYSpeed: 0.34,
  crossAmp: 0.09,
  crossK: 3.1,
  crossSpeed: 0.5,
  /** Lens term: cells compress slightly toward the edges like a fisheye projection. */
  lens: 0.13,
  /** Points per polyline: enough for smooth bends, cheap enough for 60 fps. */
  samples: 44,
  /** Generation factor past the viewport (covers the strongest perspective shrink). */
  coverage: 2.05,
  /** Upper bound on the lens radius term so extreme aspect ratios stay covered. */
  lensRadiusMax: 3.2,
  /** Share of intersections that flare as soft light nodes. */
  hotFraction: 0.06,
  hotSeed: 7919,
  maxHotNodes: 22,
  /** Soft flare size range of a hot node (CSS px): min + span × size, size ∈ [0.55, 1.4]. */
  hotRadiusMin: 24,
  hotRadiusSpan: 60,
  /** Core stroke and additive halo widths (CSS px) and opacities. */
  coreWidth: 1.3,
  coreAlpha: 0.58,
  haloWidth: 4.2,
  haloAlpha: 0.16,
  glowWidth: 11,
  glowAlpha: 0.065,
  /** Fixed time used for reduced-motion frames. */
  stillTimeSec: 1.7,
} as const

/** Numeric values of every lattice parameter; defaults are `LASER_GRID`. */
export type LaserGridParams = Readonly<Record<keyof typeof LASER_GRID, number>>

/** User-facing tuning knobs (relative multipliers of the built-in look). */
export interface LaserGridTuning {
  readonly waveAmplitude: number
  readonly waveSpeed: number
  readonly spacingScale: number
}

function clampSetting(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return 1
  return Math.min(max, Math.max(min, value))
}

/**
 * Derive drawable lattice parameters from user tuning:
 * `waveAmplitude` scales every wobble term (three travelling waves + lens), `waveSpeed` scales the
 * flow speed of the three travelling waves, `spacingScale` scales the world-space lattice spacing.
 */
export function tuneLaserGrid(tuning: Partial<LaserGridTuning>, base: LaserGridParams = LASER_GRID): LaserGridParams {
  const amplitude = clampSetting(tuning.waveAmplitude ?? 1, 0, 3)
  const speed = clampSetting(tuning.waveSpeed ?? 1, 0, 3)
  const spacing = clampSetting(tuning.spacingScale ?? 1, 0.5, 2)
  return {
    ...base,
    spacing: base.spacing * spacing,
    waveXAmp: base.waveXAmp * amplitude,
    waveYAmp: base.waveYAmp * amplitude,
    crossAmp: base.crossAmp * amplitude,
    lens: base.lens * amplitude,
    waveXSpeed: base.waveXSpeed * speed,
    waveYSpeed: base.waveYSpeed * speed,
    crossSpeed: base.crossSpeed * speed,
  }
}

export interface LaserGridPoint {
  readonly x: number
  readonly y: number
  /** Depth weight in [0, 1]: 1 is nearest to the viewer. */
  readonly near: number
}

export interface LaserGridLine {
  readonly id: number
  readonly family: 'col' | 'row'
  readonly points: readonly LaserGridPoint[]
}

export interface LaserGridHotNode {
  readonly x: number
  readonly y: number
  /** Radius of the soft glow sprite in CSS px. */
  readonly radius: number
  /** Twinkling brightness in (0, 1]. */
  readonly intensity: number
}

export interface LaserGridFrame {
  readonly lines: readonly LaserGridLine[]
  readonly hotNodes: readonly LaserGridHotNode[]
  readonly columns: number
  readonly rows: number
}

export interface LaserGridDrawOptions {
  readonly width: number
  readonly height: number
  readonly timeSec: number
  readonly from: Palette
  readonly to: Palette
  readonly blend: number
  /** When false only the crisp core pass and tiny node dots are drawn (low tier / reduced). */
  readonly glow: boolean
  /** Lattice parameters (see `tuneLaserGrid`); defaults to the built-in `LASER_GRID`. */
  readonly params?: LaserGridParams
}

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value
}

/** Cheap deterministic hash → [0, 1). */
function hash01(a: number, b: number, c: number, d = 0): number {
  let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 2246822519) + Math.imul(d | 0, 3266489917)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}

function project(X: number, Y: number, width: number, height: number, timeSec: number, params: LaserGridParams): LaserGridPoint {
  const phaseX = X * params.waveXK + timeSec * params.waveXSpeed
  const phaseY = Y * params.waveYK - timeSec * params.waveYSpeed
  const phaseD = (X * 0.8 + Y) * params.crossK + timeSec * params.crossSpeed
  const radius2 = Math.min(X * X + 0.7 * Y * Y, params.lensRadiusMax)
  const dz = params.waveXAmp * Math.sin(phaseX)
    + params.waveYAmp * Math.sin(phaseY)
    + params.crossAmp * Math.sin(phaseD)
    + params.lens * radius2
  // Clamp the denominator only for extreme amplitudes: it never engages for the built-in values,
  // but keeps large wobble settings from magnifying through a vanishing focal term.
  const m = params.focal / Math.max(params.focal * 0.3, params.focal + dz)
  const amp = params.waveXAmp + params.waveYAmp + params.crossAmp
  return {
    x: width / 2 + X * height * m,
    y: height / 2 + Y * height * m,
    near: amp > 1e-6 ? clamp01(0.5 - dz / (2 * amp)) : 0.5,
  }
}

/**
 * Build the lattice for one instant. Deterministic: the same viewport and time always yield
 * the same lines and hot nodes. Time only enters through smooth sinusoids, so the motion loops
 * without any seam or reset jump.
 */
export function laserGridFrame(width: number, height: number, timeSec: number, params: LaserGridParams = LASER_GRID): LaserGridFrame {
  const w = Number.isFinite(width) && width > 0 ? width : 1
  const h = Number.isFinite(height) && height > 0 ? height : 1
  const t = Number.isFinite(timeSec) ? timeSec : 0
  const s = params.spacing
  const halfH = 0.5 * params.coverage
  const halfW = Math.max(0.5, w / h / 2) * params.coverage
  const colMin = Math.ceil(-halfW / s)
  const colMax = Math.floor(halfW / s)
  const rowMin = Math.ceil(-halfH / s)
  const rowMax = Math.floor(halfH / s)
  const samples = params.samples
  const lines: LaserGridLine[] = []
  let id = 0
  for (let i = colMin; i <= colMax; i += 1) {
    const X = i * s
    const points: LaserGridPoint[] = []
    for (let k = 0; k <= samples; k += 1) {
      points.push(project(X, -halfH + (2 * halfH * k) / samples, w, h, t, params))
    }
    lines.push({ id, family: 'col', points })
    id += 1
  }
  for (let j = rowMin; j <= rowMax; j += 1) {
    const Y = j * s
    const points: LaserGridPoint[] = []
    for (let k = 0; k <= samples; k += 1) {
      points.push(project(-halfW + (2 * halfW * k) / samples, Y, w, h, t, params))
    }
    lines.push({ id, family: 'row', points })
    id += 1
  }
  const candidates: LaserGridHotNode[] = []
  for (let i = colMin; i <= colMax; i += 1) {
    for (let j = rowMin; j <= rowMax; j += 1) {
      if (hash01(i, j, params.hotSeed) >= params.hotFraction) continue
      const p = project(i * s, j * s, w, h, t, params)
      if (p.x < -40 || p.x > w + 40 || p.y < -40 || p.y > h + 40) continue
      const phase = hash01(i, j, params.hotSeed + 1) * Math.PI * 2
      const speed = 0.9 + hash01(i, j, params.hotSeed + 2) * 1.7
      const twinkle = 0.5 + 0.5 * Math.sin(t * speed + phase)
      const size = 0.55 + hash01(i, j, params.hotSeed + 3) * 0.85
      const raw = (0.45 + 0.4 * size) * (0.4 + 0.6 * twinkle) * (0.45 + 0.55 * p.near)
      candidates.push({
        x: p.x,
        y: p.y,
        radius: params.hotRadiusMin + params.hotRadiusSpan * size,
        intensity: raw > 1 ? 1 : raw,
      })
    }
  }
  candidates.sort((a, b) => b.intensity * b.radius - a.intensity * a.radius)
  return {
    lines,
    hotNodes: candidates.slice(0, params.maxHotNodes),
    columns: colMax - colMin + 1,
    rows: rowMax - rowMin + 1,
  }
}

const SPRITE_SIZE = 128
const nodeSprites = new Map<string, HTMLCanvasElement>()

/** Soft radial flare baked once per colour; drawn with drawImage by the hot nodes. */
function nodeSprite(color: string): HTMLCanvasElement | null {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null
  const cached = nodeSprites.get(color)
  if (cached !== undefined) return cached
  const canvas = document.createElement('canvas')
  canvas.width = SPRITE_SIZE
  canvas.height = SPRITE_SIZE
  const g = canvas.getContext('2d')
  if (g === null) return null
  const c = parseColor(color)
  const half = SPRITE_SIZE / 2
  const gradient = g.createRadialGradient(half, half, 0, half, half, half)
  gradient.addColorStop(0, `rgba(${c.r},${c.g},${c.b},1)`)
  gradient.addColorStop(0.18, `rgba(${c.r},${c.g},${c.b},0.6)`)
  gradient.addColorStop(0.46, `rgba(${c.r},${c.g},${c.b},0.16)`)
  gradient.addColorStop(1, `rgba(${c.r},${c.g},${c.b},0)`)
  g.fillStyle = gradient
  g.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE)
  if (nodeSprites.size >= 24) nodeSprites.clear()
  nodeSprites.set(color, canvas)
  return canvas
}

/**
 * Paint the lattice into the engine's already-cleared canvas. The caller owns the composite
 * mode (`lighter`) and the palette; this function only saves/restores its own drawing state.
 */
export function drawLaserGrid(ctx: CanvasRenderingContext2D, options: LaserGridDrawOptions): void {
  const { width, height, timeSec, from, to, blend, glow } = options
  if (!(width > 0) || !(height > 0) || !Number.isFinite(timeSec)) return
  const params = options.params ?? LASER_GRID
  const frame = laserGridFrame(width, height, timeSec, params)
  const deep = mixColor(from.rainDeep, to.rainDeep, blend)
  const mid = mixColor(from.rainMid, to.rainMid, blend)
  const bright = mixColor(from.rainBright, to.rainBright, blend)
  const head = mixColor(from.rainHead, to.rainHead, blend)
  const cx = width / 2
  const cy = height / 2
  const radius = Math.hypot(width, height) * 0.62
  const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius)
  gradient.addColorStop(0, head)
  gradient.addColorStop(0.5, bright)
  gradient.addColorStop(0.84, mid)
  gradient.addColorStop(1, deep)
  ctx.save()
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  const trace = (): void => {
    ctx.beginPath()
    for (const line of frame.lines) {
      const first = line.points[0]
      if (first === undefined) continue
      ctx.moveTo(first.x, first.y)
      for (let k = 1; k < line.points.length; k += 1) {
        const p = line.points[k]
        if (p === undefined) continue
        ctx.lineTo(p.x, p.y)
      }
    }
  }
  if (glow) {
    trace()
    ctx.strokeStyle = bright
    ctx.globalAlpha = params.glowAlpha
    ctx.lineWidth = params.glowWidth
    ctx.stroke()
    trace()
    ctx.strokeStyle = bright
    ctx.globalAlpha = params.haloAlpha
    ctx.lineWidth = params.haloWidth
    ctx.stroke()
  }
  trace()
  ctx.strokeStyle = gradient
  ctx.globalAlpha = glow ? params.coreAlpha : clamp01(params.coreAlpha * 1.15)
  ctx.lineWidth = glow ? params.coreWidth : params.coreWidth + 0.2
  ctx.stroke()
  if (glow) {
    const sprite = nodeSprite(bright)
    for (const node of frame.hotNodes) {
      if (sprite !== null) {
        ctx.globalAlpha = clamp01(node.intensity)
        ctx.drawImage(sprite, node.x - node.radius, node.y - node.radius, node.radius * 2, node.radius * 2)
      }
      ctx.globalAlpha = clamp01(node.intensity * 0.85)
      ctx.fillStyle = head
      ctx.beginPath()
      ctx.arc(node.x, node.y, 1.2 + node.radius * 0.04, 0, Math.PI * 2)
      ctx.fill()
    }
  } else {
    ctx.fillStyle = head
    for (const node of frame.hotNodes) {
      if (node.intensity < 0.32) continue
      ctx.globalAlpha = clamp01(node.intensity * 0.55)
      ctx.beginPath()
      ctx.arc(node.x, node.y, 1.2, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  ctx.restore()
}
