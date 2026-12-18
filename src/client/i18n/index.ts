// Tiny dictionary translator (zh-CN / en-US) with {placeholder} interpolation and English fallback.
import zhCN from './zh-CN.ts'
import enUS from './en-US.ts'

export type Translate = (key: string, params?: Readonly<Record<string, string | number>>) => string

export type Locale = 'zh-CN' | 'en-US'

export const LOCALES: readonly Locale[] = ['zh-CN', 'en-US']

/** Chinese-first by default: an English system locale should not force the plugin UI to English. */
export const DEFAULT_LOCALE: Locale = 'zh-CN'

/** localStorage key remembering the in-plugin language choice (managed only by this plugin). */
export const LOCALE_STORAGE_KEY = 'dsh-the-matrix.locale'

export interface LocaleStorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export interface LocaleStore {
  get(): Locale
  set(locale: Locale): void
  subscribe(listener: () => void): () => void
}

export function isLocale(value: unknown): value is Locale {
  return value === 'zh-CN' || value === 'en-US'
}

function defaultStorage(): LocaleStorageLike | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

function readStoredLocale(storage: LocaleStorageLike | null): Locale | null {
  if (storage === null) return null
  try {
    const raw = storage.getItem(LOCALE_STORAGE_KEY)
    return isLocale(raw) ? raw : null
  } catch {
    return null
  }
}

function writeStoredLocale(storage: LocaleStorageLike | null, locale: Locale): void {
  if (storage === null) return
  try {
    storage.setItem(LOCALE_STORAGE_KEY, locale)
  } catch {
    // Private mode or a full quota only loses persistence; the in-memory choice still applies.
  }
}

/** Resolve the UI language: saved in-plugin choice first, otherwise Simplified Chinese. */
export function detectLocale(storage: LocaleStorageLike | null = defaultStorage()): Locale {
  return readStoredLocale(storage) ?? DEFAULT_LOCALE
}

/**
 * Observable language preference. React components subscribe with useSyncExternalStore so the
 * config page and The Matrix view re-render as soon as the user switches language.
 */
export function createLocaleStore(storage: LocaleStorageLike | null = defaultStorage(), initial?: Locale): LocaleStore {
  let current: Locale = initial !== undefined && isLocale(initial) ? initial : detectLocale(storage)
  const listeners = new Set<() => void>()
  return {
    get: (): Locale => current,
    set: (locale: Locale): void => {
      if (!isLocale(locale) || locale === current) return
      current = locale
      writeStoredLocale(storage, locale)
      for (const listener of Array.from(listeners)) listener()
    },
    subscribe: (listener: () => void): (() => void) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}

export function translate(locale: Locale, key: string, params?: Readonly<Record<string, string | number>>): string {
  const table = locale === 'zh-CN' ? zhCN : enUS
  let template = table[key] ?? enUS[key] ?? key
  if (params !== undefined) {
    for (const [name, value] of Object.entries(params)) {
      template = template.split(`{${name}}`).join(String(value))
    }
  }
  return template
}

export function createTranslator(locale: Locale): Translate {
  return (key, params) => translate(locale, key, params)
}

/** Translator that reads the store on every call, so a language switch re-renders with fresh copy. */
export function createLiveTranslator(store: LocaleStore): Translate {
  return (key, params) => translate(store.get(), key, params)
}
