// Presentation shell for the rain layer: decorative backdrop, canvas, readability scrim and
// the one-shot error entry flash. All of it is aria-hidden; the canvas never receives input.
import type { Ref } from 'react'

export interface RainStageProps {
  readonly canvasRef: Ref<HTMLCanvasElement>
  /** Bumps once per error entry to replay the 90 ms, ≤12 % red flash. 0 = never entered error. */
  readonly flashKey: number
}

export function RainStage({ canvasRef, flashKey }: RainStageProps) {
  return (
    <>
      <div className="tm-backdrop" aria-hidden="true" />
      <canvas ref={canvasRef} className="tm-rain" aria-hidden="true" data-tm-rain="" />
      <div className="tm-scrim" aria-hidden="true" />
      {flashKey > 0 ? <div key={flashKey} className="tm-error-flash" aria-hidden="true" data-tm-flash="" /> : null}
    </>
  )
}
