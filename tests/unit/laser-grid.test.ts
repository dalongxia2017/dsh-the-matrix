import test from 'node:test'
import assert from 'node:assert/strict'
import {
  drawLaserGrid, LASER_GRID, laserGridFrame, type LaserGridFrame,
} from '../../src/client/engine/LaserGrid.ts'
import { IDLE_PALETTE, REVIEW_PALETTE } from '../../src/shared/palette.ts'

const VIEWPORTS: readonly (readonly [number, number])[] = [
  [1920, 1048], [1366, 768], [1135, 509], [2560, 1080], [5120, 1440],
  [390, 844], [280, 653], [844, 390], [768, 1024], [320, 240],
]

function bounds(frame: LaserGridFrame): { minX: number; maxX: number; minY: number; maxY: number } {
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const line of frame.lines) {
    for (const p of line.points) {
      if (p.x < minX) minX = p.x
      if (p.x > maxX) maxX = p.x
      if (p.y < minY) minY = p.y
      if (p.y > maxY) maxY = p.y
    }
  }
  return { minX, maxX, minY, maxY }
}

test('the lattice covers the whole viewport on aspect ratios from phone to superwide', () => {
  for (const [w, h] of VIEWPORTS) {
    for (const t of [0, 1.7, 13.31, 59.9]) {
      const frame = laserGridFrame(w, h, t)
      const b = bounds(frame)
      const label = `${w}x${h}@${t}`
      assert.ok(b.minX <= 0, `${label}: lines must reach the left edge (minX=${b.minX})`)
      assert.ok(b.maxX >= w, `${label}: lines must reach the right edge (maxX=${b.maxX})`)
      assert.ok(b.minY <= 0, `${label}: lines must reach the top edge (minY=${b.minY})`)
      assert.ok(b.maxY >= h, `${label}: lines must reach the bottom edge (maxY=${b.maxY})`)
    }
  }
})

test('every line is finite, densely sampled and the sheet stays bounded', () => {
  const [w, h] = [1920, 1048]
  const frame = laserGridFrame(w, h, 4.2)
  assert.ok(frame.lines.length > 20, 'lattice has enough lines to fill the stage')
  assert.ok(frame.lines.length < 110, 'lattice stays cheap on a desktop viewport')
  assert.equal(frame.columns + frame.rows, frame.lines.length)
  for (const line of frame.lines) {
    assert.equal(line.points.length, LASER_GRID.samples + 1)
    for (const p of line.points) {
      assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y), 'projection stays finite')
      assert.ok(p.near >= 0 && p.near <= 1, 'depth weight is normalised')
      assert.ok(p.x > -w * 3 && p.x < w * 4 && p.y > -h * 3 && p.y < h * 4, 'no runaway coordinates')
    }
  }
})

test('small portrait phones still receive both line families and hot nodes', () => {
  const frame = laserGridFrame(390, 844, 2.5)
  const cols = frame.lines.filter((line) => line.family === 'col')
  const rows = frame.lines.filter((line) => line.family === 'row')
  assert.ok(cols.length >= 5, `columns: ${cols.length}`)
  assert.ok(rows.length >= 10, `rows: ${rows.length}`)
  assert.ok(frame.hotNodes.length > 0, 'at least one intersection flares on a phone')
})

test('geometry is deterministic for the same instant and changes smoothly over time', () => {
  const [w, h] = [1920, 1048]
  const a = laserGridFrame(w, h, 7.5)
  const b = laserGridFrame(w, h, 7.5)
  assert.deepEqual(a, b, 'same viewport and time give identical frames')
  const c = laserGridFrame(w, h, 7.516)
  assert.equal(c.lines.length, a.lines.length)
  assert.notDeepEqual(c.lines[0]?.points[10], a.lines[0]?.points[10])
  for (let li = 0; li < a.lines.length; li += 1) {
    const pa = a.lines[li]?.points ?? []
    const pc = c.lines[li]?.points ?? []
    for (let k = 0; k < pa.length; k += 1) {
      const p0 = pa[k]
      const p1 = pc[k]
      if (p0 === undefined || p1 === undefined) continue
      const moved = Math.hypot(p1.x - p0.x, p1.y - p0.y)
      assert.ok(moved < 20, `a 16 ms step moves points only slightly (moved ${moved.toFixed(2)} px)`)
    }
  }
})

test('ambient wobble stays gentle while the lattice still flows', () => {
  const travelling = LASER_GRID.waveXAmp + LASER_GRID.waveYAmp + LASER_GRID.crossAmp
  assert.ok(travelling <= 0.45, `travelling wave amplitude ${travelling} should stay gentle`)
  assert.ok(LASER_GRID.lens <= 0.15, `lens term ${LASER_GRID.lens} should stay gentle`)
  const a = laserGridFrame(1920, 1048, 5)
  const b = laserGridFrame(1920, 1048, 6.5)
  assert.notDeepEqual(a.lines[0]?.points[22], b.lines[0]?.points[22], 'the sheet still undulates over time')
})

test('hot nodes are bounded, inside the stage and twinkle within range', () => {
  for (const [w, h] of VIEWPORTS) {
    const frame = laserGridFrame(w, h, 3.3)
    assert.ok(frame.hotNodes.length <= LASER_GRID.maxHotNodes)
    for (const node of frame.hotNodes) {
      assert.ok(Number.isFinite(node.x) && Number.isFinite(node.y))
      assert.ok(node.x >= -40 && node.x <= w + 40 && node.y >= -40 && node.y <= h + 40)
      assert.ok(node.radius >= LASER_GRID.hotRadiusMin && node.radius <= LASER_GRID.hotRadiusMin + LASER_GRID.hotRadiusSpan * 1.4)
      assert.ok(node.intensity > 0 && node.intensity <= 1)
    }
  }
})

test('invalid inputs fall back to a finite frame instead of throwing', () => {
  const cases: readonly (readonly [number, number, number])[] = [
    [0, 0, 0], [-10, 50, 1], [800, Number.NaN, 1], [800, 600, Number.NaN], [Number.POSITIVE_INFINITY, 600, 1],
  ]
  for (const [w, h, t] of cases) {
    const frame = laserGridFrame(w, h, t)
    assert.ok(frame.lines.length > 0)
    for (const line of frame.lines) {
      for (const p of line.points) assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y))
    }
  }
})

function recordingContext(): { ctx: CanvasRenderingContext2D; strokes: () => number; balanced: () => boolean; drawn: () => number } {
  let save = 0
  let restore = 0
  let stroke = 0
  let drawImage = 0
  const gradient = { addColorStop: (): void => {} }
  const ctx = {
    lineJoin: 'miter',
    lineCap: 'butt',
    strokeStyle: '',
    fillStyle: '',
    globalAlpha: 1,
    lineWidth: 1,
    save: (): void => { save += 1 },
    restore: (): void => { restore += 1 },
    beginPath: (): void => {},
    moveTo: (): void => {},
    lineTo: (): void => {},
    stroke: (): void => { stroke += 1 },
    arc: (): void => {},
    fill: (): void => {},
    createRadialGradient: (): { addColorStop: () => void } => gradient,
    drawImage: (): void => { drawImage += 1 },
  }
  return {
    ctx: ctx as unknown as CanvasRenderingContext2D,
    strokes: () => stroke,
    balanced: () => save === restore && save > 0,
    drawn: () => drawImage,
  }
}

test('drawLaserGrid paints core passes and restores canvas state for glow on and off', () => {
  for (const glow of [true, false]) {
    const recorder = recordingContext()
    drawLaserGrid(recorder.ctx, {
      width: 1920, height: 1048, timeSec: 2.2, from: IDLE_PALETTE, to: REVIEW_PALETTE, blend: 0.5, glow,
    })
    assert.ok(recorder.strokes() >= (glow ? 3 : 1), 'at least the core polyline pass is stroked')
    assert.ok(recorder.balanced(), 'save/restore are balanced')
    if (glow) assert.equal(recorder.drawn(), 0, 'no sprite bitmap is created without a DOM')
  }
  const recorder = recordingContext()
  drawLaserGrid(recorder.ctx, {
    width: 0, height: 0, timeSec: 1, from: IDLE_PALETTE, to: IDLE_PALETTE, blend: 1, glow: true,
  })
  assert.equal(recorder.strokes(), 0, 'empty viewport draws nothing')
})
