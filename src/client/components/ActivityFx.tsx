// Decorative ambient layer behind the backdrop. All motion and colour live in matrix.css
// under `.tm-root`; reduced motion hides this layer entirely.
import type { ActivityPresentationKind } from '../../shared/activity.ts'

export interface ActivityFxProps {
  readonly phase: ActivityPresentationKind | undefined
}

export function ActivityFx(props: ActivityFxProps) {
  const { phase } = props
  if (phase === undefined || phase === 'idle') return null
  return <div className="tm-activity-fx" data-tm-fx={phase} aria-hidden="true" />
}
