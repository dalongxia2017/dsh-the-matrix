// Derives the Matrix view model from the host-provided conversation hooks.
// The client never folds raw session events: approvals come from our host projection,
// pending questions from the host `userQuestions` projection, and transcript rows from `useChat`.
import { useMemo } from 'react'
import { deriveActivity, type ActivityState } from '../../shared/activity.ts'
import { selectCompletion, type CompletionResult } from '../../shared/completion.ts'
import { normalizeConfig, type MatrixConfig } from '../../shared/config.ts'
import { MATRIX_PROJECTION_KEY } from '../../shared/protocol.ts'
import { isStreaming, scanErrors, selectEntries } from '../../shared/selectors.ts'
import { buildReviewItems, deriveMode } from '../../shared/state.ts'
import type {
  ApprovalView, ErrorIncident, MatrixMode, PendingUserQuestionView, RawChatNode, RetryInfo, ReviewItem,
  TranscriptEntry,
} from '../../shared/types.ts'

export interface MatrixChatNodes { get(key: string): RawChatNode | undefined }

export interface MatrixChatSnapshot {
  readonly order?: readonly string[]
  readonly nodes?: MatrixChatNodes
}

export interface MatrixSessionSnapshot {
  readonly running?: boolean
  readonly openError?: unknown
  readonly openState?: unknown
  readonly loadingOlder?: boolean
  readonly historyLoadStatus?: unknown
}

export type UseChatHook = <T>(selector: (snapshot: MatrixChatSnapshot) => T) => T
export type UseSessionHook = <T>(selector: (snapshot: MatrixSessionSnapshot) => T) => T
export type UseProjectionHook = (key: string) => unknown

const EMPTY_ORDER: readonly string[] = []
const EMPTY_CHAT: MatrixChatSnapshot = { order: EMPTY_ORDER, nodes: { get: () => undefined } }
const EMPTY_SESSION: MatrixSessionSnapshot = {}

function fallbackUseChat<T>(selector: (snapshot: MatrixChatSnapshot) => T): T {
  return selector(EMPTY_CHAT)
}

function fallbackUseSession<T>(selector: (snapshot: MatrixSessionSnapshot) => T): T {
  return selector(EMPTY_SESSION)
}

function fallbackUseProjection(_key: string): unknown {
  return undefined
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isApproval(value: unknown): value is ApprovalView {
  return isRecord(value) && typeof value.id === 'string' && typeof value.toolName === 'string'
}

function isPendingQuestion(value: unknown): value is PendingUserQuestionView {
  return isRecord(value) && typeof value.callId === 'string' && Array.isArray(value.questions)
}

function readApprovals(wire: unknown): readonly ApprovalView[] {
  if (!isRecord(wire) || !Array.isArray(wire.pending)) return []
  return wire.pending.filter(isApproval)
}

function readPendingQuestions(projection: unknown): readonly PendingUserQuestionView[] {
  if (!isRecord(projection) || !Array.isArray(projection.active)) return []
  return projection.active.filter(isPendingQuestion)
}

export interface MatrixModelDeps {
  readonly useChat?: UseChatHook
  readonly useSession?: UseSessionHook
  readonly useProjection?: UseProjectionHook
}

export interface MatrixModelResult {
  readonly chat: MatrixChatSnapshot
  readonly session: MatrixSessionSnapshot
  readonly order: readonly string[]
  readonly entries: readonly TranscriptEntry[]
  readonly streaming: boolean
  readonly activity: ActivityState
  readonly error?: ErrorIncident
  readonly retry?: RetryInfo
  readonly reviewItems: readonly ReviewItem[]
  readonly completion?: CompletionResult
  readonly mode: MatrixMode
  readonly config: MatrixConfig
  readonly getNode: (key: string) => RawChatNode | undefined
}

/**
 * Single hook that resolves everything MatrixView renders. It is called once per view render;
 * rows subscribe to their own node through `useChat` so text updates stay row-local.
 */
export function useMatrixModel(deps: MatrixModelDeps): MatrixModelResult {
  const useChat = deps.useChat ?? fallbackUseChat
  const useSession = deps.useSession ?? fallbackUseSession
  const useProjection = deps.useProjection ?? fallbackUseProjection
  const chatRaw = useChat(snapshot => snapshot)
  const chat = chatRaw ?? EMPTY_CHAT
  const sessionRaw = useSession(snapshot => snapshot)
  const session = sessionRaw ?? EMPTY_SESSION
  const wire = useProjection(MATRIX_PROJECTION_KEY)
  const questions = useProjection('userQuestions')

  const config = useMemo<MatrixConfig>(() => normalizeConfig(isRecord(wire) ? wire.config : undefined), [wire])
  const approvals = useMemo(() => readApprovals(wire), [wire])
  const pendingQuestions = useMemo(() => readPendingQuestions(questions), [questions])
  const reviewItems = useMemo(() => buildReviewItems(approvals, pendingQuestions), [approvals, pendingQuestions])

  const order = Array.isArray(chat.order) ? chat.order : EMPTY_ORDER
  const getNode = useMemo<(key: string) => RawChatNode | undefined>(() => (key: string) => {
    try {
      return chat.nodes?.get(key)
    } catch {
      return undefined
    }
  }, [chat])

  const entries = useMemo(() => selectEntries(order, getNode), [order, getNode, chat])
  const streaming = useMemo(() => isStreaming(order, getNode), [order, getNode, chat])
  const scan = useMemo(() => scanErrors(order, getNode, session.openError), [order, getNode, session.openError, chat])
  const activity = useMemo(() => deriveActivity({
    order,
    getNode,
    sessionRunning: session.running === true,
    ...(scan.retry !== undefined ? { retry: scan.retry } : {}),
  }), [order, getNode, session.running, scan.retry, chat])
  // Only a fully idle turn may produce a result: while the model is thinking, generating,
  // preparing/running tools or retrying, any settled interim text is still temporary output.
  const completion = useMemo(() => {
    if (activity.kind !== 'idle') return undefined
    return selectCompletion(order, getNode, { sessionRunning: session.running === true })
  }, [order, getNode, chat, activity.kind, session.running])
  const mode = deriveMode({
    hasPendingReviews: reviewItems.length > 0,
    hasActiveError: scan.activeError !== undefined,
    isActive: activity.kind !== 'idle',
  })

  return {
    chat,
    session,
    order,
    entries,
    streaming,
    activity,
    ...(scan.activeError !== undefined ? { error: scan.activeError } : {}),
    ...(scan.retry !== undefined ? { retry: scan.retry } : {}),
    reviewItems,
    ...(completion !== undefined ? { completion } : {}),
    mode,
    config,
    getNode,
  }
}
