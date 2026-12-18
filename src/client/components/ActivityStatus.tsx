// Small non-interactive pill that names the current agent activity phase.
// It only renders a structural summary (never reasoning text or tool payloads).
import type { ActivityPresentation } from '../../shared/activity.ts'

export interface ActivityStatusProps {
  readonly presentation: ActivityPresentation | undefined
}

export function ActivityStatus(props: ActivityStatusProps) {
  const { presentation } = props
  if (presentation === undefined) return null
  return (
    <div
      className="tm-activity"
      role="status"
      aria-live="polite"
      aria-atomic="true"
      data-tm-activity-pill={presentation.kind}
    >
      <span className="tm-activity-dot" aria-hidden="true" />
      <span className="tm-activity-label">{presentation.label}</span>
      {presentation.more !== undefined
        ? <span className="tm-activity-more">{presentation.more}</span>
        : null}
    </div>
  )
}
