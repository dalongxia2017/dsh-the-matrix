// Subscribe the Matrix view to DSH's shared configuration form so saved appearance edits
// (committed by the Host and broadcast to every browser) reach the running engine live.
import { useMemo, useSyncExternalStore } from 'react'
import type { MatrixConfig } from '../../shared/config.ts'
import {
  mergeLiveConfig,
  UNAVAILABLE_CONFIG_SNAPSHOT,
  type ConfigFormLike,
  type ConfigFormSnapshotLike,
} from '../config/configForm.ts'

const NOOP_SUBSCRIBE = (): void => undefined

export function useLiveConfig(base: MatrixConfig, form: ConfigFormLike<Record<string, unknown>> | null): MatrixConfig {
  const snapshot = useSyncExternalStore<ConfigFormSnapshotLike<Record<string, unknown>>>(
    onStoreChange => (form === null ? NOOP_SUBSCRIBE : form.subscribe(onStoreChange)),
    () => (form === null ? UNAVAILABLE_CONFIG_SNAPSHOT : form.getSnapshot()),
    () => UNAVAILABLE_CONFIG_SNAPSHOT,
  )
  return useMemo(() => mergeLiveConfig(base, snapshot), [base, snapshot])
}
