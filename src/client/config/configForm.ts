// Structural client-side types for DSH's shared configuration forms (no imports from host packages).
// Only the members this plugin uses are declared so the bundle stays independent of DSH internals.
import { normalizeConfig, type MatrixConfig } from '../../shared/config.ts'

/** Settings namespace == row id declared in cordis.patch.yml (also the Host entry's options.id). */
export const MATRIX_CONFIG_NAMESPACE = 'dsh-the-matrix'
/** Keyed `plugins.row.config` slot key: `<bundle package name>#<row id>`. */
export const MATRIX_CONFIG_ROW_KEY = 'dsh-the-matrix#dsh-the-matrix'

export type ConfigFormStatus = 'loading' | 'ready' | 'unavailable'

export interface ConfigFormSnapshotLike<T> {
  readonly status: ConfigFormStatus
  readonly value: T | undefined
  readonly base: unknown
  readonly user: unknown
  readonly revision: number | undefined
  readonly writable: boolean
}

export type SettingsPathOpView =
  | { readonly op: 'set'; readonly path: readonly string[]; readonly value: unknown }
  | { readonly op: 'unset'; readonly path: readonly string[] }

export interface ConfigFormLike<T> {
  getSnapshot(): ConfigFormSnapshotLike<T>
  subscribe(listener: () => void): () => void
  mutate(ops: readonly SettingsPathOpView[], expectedRevision?: number): Promise<boolean>
  set(field: string, value: unknown): Promise<boolean>
  unset(field: string): Promise<boolean>
}

export interface ConfigFormsLike {
  get<T>(entryId: string): ConfigFormLike<T>
  whileServed(namespaces: readonly string[], register: (served: ReadonlySet<string>) => (() => void) | void): () => void
}

function isFunction(value: unknown): value is (...args: never[]) => unknown {
  return typeof value === 'function'
}

export function isConfigFormsLike(value: unknown): value is ConfigFormsLike {
  if (typeof value !== 'object' || value === null) return false
  const record = value as Record<string, unknown>
  return isFunction(record.get) && isFunction(record.whileServed)
}

export function isConfigFormLike<T>(value: unknown): value is ConfigFormLike<T> {
  if (typeof value !== 'object' || value === null) return false
  const record = value as Record<string, unknown>
  return isFunction(record.getSnapshot) && isFunction(record.subscribe) && isFunction(record.mutate)
}

/** Snapshot used when no configuration form service is attached (server render / service absent). */
export const UNAVAILABLE_CONFIG_SNAPSHOT: ConfigFormSnapshotLike<Record<string, unknown>> = Object.freeze({
  status: 'unavailable',
  value: undefined,
  base: undefined,
  user: undefined,
  revision: undefined,
  writable: false,
})

/**
 * Overlay the live appearance section served by DSH config forms on top of the activation
 * snapshot delivered over the projection wire. Ordinary sections (motion, quality, review,
 * error) only change through a plugin reload and keep coming from the wire.
 */
export function mergeLiveConfig(base: MatrixConfig, snapshot: ConfigFormSnapshotLike<unknown>): MatrixConfig {
  if (snapshot.status !== 'ready' || snapshot.value === undefined) return base
  const value = snapshot.value
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return base
  const appearance = (value as Record<string, unknown>).appearance
  if (appearance === undefined) return base
  return normalizeConfig({ ...base, appearance })
}
