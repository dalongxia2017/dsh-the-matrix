// Client entry (bundled to lib/client.js and self-registered through window.__ModuleLoader__).
// Registers the optional "The Matrix" conversation view and its Plugins-page configuration page,
// and injects the scoped stylesheets.
import { useSyncExternalStore } from 'react'
import { MatrixView, type MatrixViewProps } from './MatrixView.tsx'
import { MatrixConfigPage } from './components/MatrixConfigPage.tsx'
import {
  isConfigFormsLike,
  MATRIX_CONFIG_NAMESPACE,
  MATRIX_CONFIG_ROW_KEY,
  type ConfigFormLike,
  type ConfigFormsLike,
} from './config/configForm.ts'
import { createLiveTranslator, createLocaleStore } from './i18n/index.ts'
import configCss from './styles/config.css'
import matrixCss from './styles/matrix.css'
import tokensCss from './styles/tokens.css'

export const name = 'dsh-the-matrix'
// Only the public slot registry is required; react / react/jsx-runtime are resolved by the host loader.
export const inject: readonly string[] = ['slots']

interface SlotRegisterOptions {
  readonly name: string
  readonly id?: string
  readonly key?: string
  readonly order?: number
  readonly label?: string | (() => string)
}

interface SlotsService {
  register<P>(options: SlotRegisterOptions, component: (props: P) => unknown): () => void
  inject(owner: string, callback: () => (() => void) | void): (() => void) | void
}

interface ClientContext {
  readonly slots: SlotsService
  readonly configForms?: unknown
  effect?(callback: () => (() => void) | void, label?: string): (() => void) | void
  get?(name: string): unknown
  inject?(deps: readonly string[], callback: (child: ClientContext) => void): unknown
}

interface ConfigPageProps {
  readonly view?: 'summary' | 'page'
  readonly form?: unknown
}

const STYLE_ATTRIBUTE = 'data-dsh-the-matrix'

export function apply(ctx: ClientContext): void {
  // Chinese-first interface with an explicit 中文 / English switch stored in this browser.
  const localeStore = createLocaleStore()
  const t = createLiveTranslator(localeStore)
  const configFormRef: { current: ConfigFormLike<Record<string, unknown>> | null } = { current: null }
  let configPageRegistered = false

  const mountStyles = (): (() => void) => {
    if (typeof document === 'undefined') return () => undefined
    const style = document.createElement('style')
    style.setAttribute(STYLE_ATTRIBUTE, '')
    style.textContent = `${tokensCss}\n${matrixCss}\n${configCss}`
    // Never touch host layout containers: append a scoped stylesheet to the document element and remove it on dispose.
    document.documentElement.appendChild(style)
    return () => {
      style.remove()
    }
  }

  if (typeof ctx.effect === 'function') {
    ctx.effect(mountStyles, 'the-matrix: styles')
  } else {
    mountStyles()
  }

  function MatrixBoundView(props: Omit<MatrixViewProps, 't'>) {
    // Subscribe so labels owned by the host (tab title) and floating panels follow the language switch.
    useSyncExternalStore(localeStore.subscribe, localeStore.get, localeStore.get)
    return <MatrixView {...props} configForm={configFormRef.current} t={t} />
  }

  function MatrixConfigBoundPage(props: ConfigPageProps) {
    const locale = useSyncExternalStore(localeStore.subscribe, localeStore.get, localeStore.get)
    return (
      <MatrixConfigPage
        view={props.view}
        form={configFormRef.current}
        t={t}
        locale={locale}
        onLocaleChange={localeStore.set}
      />
    )
  }

  // DSH's Plugins page renders a row's own configuration page through the keyed
  // `plugins.row.config` slot. The shared ConfigForm is the single source of truth for the
  // volatile appearance section: the same form feeds the Matrix view so saves apply live.
  const attachConfigForms = (candidate: unknown): void => {
    if (!isConfigFormsLike(candidate)) return
    const services: ConfigFormsLike = candidate
    let form: ConfigFormLike<Record<string, unknown>>
    try {
      form = services.get<Record<string, unknown>>(MATRIX_CONFIG_NAMESPACE)
    } catch {
      return
    }
    if (form === null || typeof form !== 'object') return
    configFormRef.current = form
    if (configPageRegistered) return
    configPageRegistered = true
    const registerPage = (): (() => void) | void => ctx.slots.inject('plugins.row.config', () => ctx.slots.register<ConfigPageProps>(
      { name: 'plugins.row.config', key: MATRIX_CONFIG_ROW_KEY },
      MatrixConfigBoundPage,
    ))
    if (typeof ctx.effect === 'function') {
      ctx.effect(() => services.whileServed([MATRIX_CONFIG_NAMESPACE], registerPage), 'the-matrix: configuration page')
    } else {
      services.whileServed([MATRIX_CONFIG_NAMESPACE], registerPage)
    }
  }

  ctx.slots.inject('conversation.view', () => ctx.slots.register<Omit<MatrixViewProps, 't'>>(
    { name: 'conversation.view', id: 'thematrix', order: 50, label: () => t('view.label') },
    MatrixBoundView,
  ))

  let direct: unknown
  try {
    direct = typeof ctx.get === 'function' ? ctx.get('configForms') : undefined
  } catch {
    direct = undefined
  }
  attachConfigForms(direct)
  // Optional injection keeps the Matrix view working on hosts without the settings UI, and picks
  // up the form service when it starts after this plugin.
  if (configFormRef.current === null && typeof ctx.inject === 'function') {
    ctx.inject(['configForms'], child => {
      let childService: unknown = child.configForms
      if (childService === undefined && typeof child.get === 'function') {
        try {
          childService = child.get('configForms')
        } catch {
          childService = undefined
        }
      }
      attachConfigForms(childService)
    })
  }
}
