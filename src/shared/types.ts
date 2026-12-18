// Pure data contracts shared by host, client and tests. No DOM, no Node, no React.

/**
 * The four visual modes: resting (idle), assistant at work (active), waiting on the user
 * (review), and terminal failure (error). Priority lives in `deriveMode`.
 */
export type MatrixMode = 'idle' | 'active' | 'review' | 'error'

/**
 * Independent rain streams: visible assistant answer text, reasoning blocks, and tool-call
 * invocation text (tool name + raw argument JSON). Each stream has its own glyph buffer.
 */
export const RAIN_STREAMS = ['text', 'reasoning', 'tool'] as const
export type RainStream = typeof RAIN_STREAMS[number]

/** One pending approval request, folded by the host from `approval/asked` → `approval/decided`. */
export interface ApprovalView {
  readonly id: string
  readonly toolName: string
  readonly callId?: string
  readonly reason?: string
  readonly askedAt: number
}

/** One question of a pending native user-question request (mirrors the host projection). */
export interface UserQuestionOptionView {
  readonly label: string
  readonly description?: string
}

export interface UserQuestionItemView {
  readonly id: string
  readonly question: string
  readonly header?: string
  readonly detail?: string
  readonly options?: readonly UserQuestionOptionView[]
  readonly multiSelect?: boolean
}

export interface PendingUserQuestionView {
  readonly callId: string
  readonly questions: readonly UserQuestionItemView[]
  readonly state: 'open' | 'continued'
}

/** Wire shape of the host `userQuestions` projection (only the fields this plugin reads). */
export interface UserQuestionsProjectionView {
  readonly active?: readonly PendingUserQuestionView[]
  readonly settled?: readonly unknown[]
}

/** Review items shown by the panel. `id` is stable across snapshots so entries do not replay. */
export type ReviewItem =
  | {
    readonly kind: 'approval'
    readonly id: string
    readonly toolName: string
    readonly reason?: string
    readonly askedAt?: number
  }
  | {
    readonly kind: 'question'
    readonly id: string
    readonly callId: string
    readonly questions: readonly UserQuestionItemView[]
    readonly state: 'open' | 'continued'
  }

/** A host-judged terminal failure that turns the whole stage red. */
export interface ErrorIncident {
  readonly id: string
  readonly source: 'turn' | 'session-open'
  /** Host-provided user-facing title when available, otherwise filled by the UI from i18n. */
  readonly title?: string
  /** Host-provided user-facing message, shown verbatim. */
  readonly message: string
  readonly turn?: number
  readonly step?: number
  readonly seq?: number
  readonly code?: string
  readonly time?: number
}

/** Transient automatic retry state (never turns the stage red). */
export interface RetryInfo {
  readonly attempts?: number
  readonly current?: number
  readonly inFlight: boolean
}

/** Minimal structural view of a chat node, as read by pure selectors. */
export interface RawChatNode {
  readonly kind?: string
  readonly visibility?: string
  readonly anchorSeq?: number
  readonly data?: unknown
}

export type RawNodeLookup = (key: string) => RawChatNode | undefined

/** A renderable row in the reading lane. */
export interface TranscriptEntry {
  readonly key: string
  readonly kind: 'assistant' | 'user' | 'retry'
}

/** Fully resolved view model for one render. */
export interface MatrixModel {
  readonly mode: MatrixMode
  readonly reviewItems: readonly ReviewItem[]
  readonly error?: ErrorIncident
  readonly retry?: RetryInfo
  readonly entries: readonly TranscriptEntry[]
  readonly streaming: boolean
}
