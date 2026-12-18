// Plugin configuration page rendered inside DSH's Plugins page (keyed `plugins.row.config` slot).
// Edits are staged locally, validated, and written atomically through the host-owned ConfigForm;
// the Matrix view reads the same shared form so saved appearance changes apply without a reload.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { DEFAULT_CONFIG, type AppearanceConfig, type GlowSetting } from '../../shared/config.ts'
import type { MatrixMode } from '../../shared/types.ts'
import {
  appearanceFromValue,
  appearanceToDraft,
  buildAppearance,
  formatDraftNumber,
  GLOW_SETTINGS,
  hasUnsavedEdits,
  NUMERIC_FIELDS,
  normalizeHexColor,
  sliderValue,
  STAGE_COLOR_MODES,
  type AppearanceDraft,
  type DraftIssue,
  type NumericFieldKey,
} from '../config/appearanceDraft.ts'
import {
  UNAVAILABLE_CONFIG_SNAPSHOT,
  type ConfigFormLike,
  type ConfigFormSnapshotLike,
} from '../config/configForm.ts'
import { LOCALES, type Locale, type Translate } from '../i18n/index.ts'

export interface MatrixConfigPageProps {
  /** `summary` is rendered in the plugin row description; `page` is the full configuration view. */
  readonly view?: 'summary' | 'page'
  readonly form: ConfigFormLike<Record<string, unknown>> | null
  readonly t: Translate
  /** Active interface language of the plugin (stored in this browser, not part of the Host config). */
  readonly locale: Locale
  readonly onLocaleChange: (locale: Locale) => void
}

type Notice =
  | { readonly kind: 'idle' }
  | { readonly kind: 'saved' }
  | { readonly kind: 'refused' }
  | { readonly kind: 'error'; readonly message: string }

const NOOP_SUBSCRIBE = (): void => undefined

function useFormSnapshot(form: ConfigFormLike<Record<string, unknown>> | null): ConfigFormSnapshotLike<Record<string, unknown>> {
  return useSyncExternalStore(
    onStoreChange => (form === null ? NOOP_SUBSCRIBE : form.subscribe(onStoreChange)),
    () => (form === null ? UNAVAILABLE_CONFIG_SNAPSHOT : form.getSnapshot()),
    () => UNAVAILABLE_CONFIG_SNAPSHOT,
  )
}

function isGlowSetting(value: string): value is GlowSetting {
  return value === 'auto' || value === 'on' || value === 'off'
}

function issueMessage(issue: DraftIssue, t: Translate): string {
  return t(issue.messageKey, { ...issue.params, label: t(issue.labelKey) })
}

function describeError(error: unknown): string {
  if (error instanceof Error && error.message !== '') return error.message
  return String(error)
}

function defaultsDraft(): AppearanceDraft {
  return appearanceToDraft(DEFAULT_CONFIG.appearance)
}

export function MatrixConfigPage(props: MatrixConfigPageProps) {
  const { form, t, view, locale, onLocaleChange } = props
  const snapshot = useFormSnapshot(form)
  const live = useMemo(() => appearanceFromValue(snapshot.value), [snapshot])
  const [draft, setDraft] = useState<AppearanceDraft | null>(null)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState<Notice>({ kind: 'idle' })
  const baselineRef = useRef<AppearanceConfig>(live)

  // Re-seed the draft from the Host whenever it changes, unless the user has unsaved edits.
  useEffect(() => {
    const previous = baselineRef.current
    setDraft(prev => (prev === null || !hasUnsavedEdits(previous, prev) ? appearanceToDraft(live) : prev))
    baselineRef.current = live
  }, [live])

  const built = useMemo(() => (draft === null ? null : buildAppearance(live, draft)), [live, draft])
  const issueByField = useMemo(() => {
    const map = new Map<string, DraftIssue>()
    if (built !== null) for (const issue of built.invalid) map.set(issue.field, issue)
    return map
  }, [built])

  if (view === 'summary') {
    return <p className="tm-config-summary">{t('config.summary')}</p>
  }

  const header = (
    <header className="tm-config-head">
      <div className="tm-config-head-row">
        <h3 className="tm-config-title">{t('config.title')}</h3>
        <div className="tm-config-lang" role="group" aria-label={t('config.language')}>
          {LOCALES.map(option => (
            <button
              key={option}
              type="button"
              className={`tm-config-lang-button${locale === option ? ' tm-config-lang-button--active' : ''}`}
              aria-pressed={locale === option}
              onClick={() => { if (option !== locale) onLocaleChange(option) }}
            >
              {t(`config.language.${option}`)}
            </button>
          ))}
        </div>
      </div>
      <p className="tm-config-subtitle">{t('config.subtitle')}</p>
    </header>
  )

  if (form === null || snapshot.status === 'unavailable') {
    return (
      <section className="tm-config" aria-label={t('config.title')}>
        {header}
        <p className="tm-config-banner tm-config-banner--muted" role="status">{t('config.unavailable')}</p>
      </section>
    )
  }

  if (snapshot.status === 'loading' || draft === null || built === null) {
    return (
      <section className="tm-config" aria-label={t('config.title')} aria-busy="true">
        {header}
        <p className="tm-config-banner tm-config-banner--muted" role="status">{t('config.loading')}</p>
      </section>
    )
  }

  const writable = snapshot.writable && !saving
  const dirty = built.ops.length > 0 || built.invalid.length > 0
  const canSave = writable && snapshot.status === 'ready' && built.ops.length > 0 && built.invalid.length === 0 && built.value !== null

  const editDraft = (update: (previous: AppearanceDraft) => AppearanceDraft): void => {
    setDraft(previous => (previous === null ? previous : update(previous)))
    setNotice(previousNotice => (previousNotice.kind === 'idle' ? previousNotice : { kind: 'idle' }))
  }

  const setNumber = (key: keyof AppearanceDraft['numbers'], raw: string): void => {
    editDraft(previous => ({ ...previous, numbers: { ...previous.numbers, [key]: raw } }))
  }

  const setColor = (mode: MatrixMode, raw: string): void => {
    editDraft(previous => ({ ...previous, colors: { ...previous.colors, [mode]: raw } }))
  }

  const setGlow = (value: GlowSetting): void => {
    editDraft(previous => ({ ...previous, glow: value }))
  }

  const discard = (): void => {
    baselineRef.current = live
    setDraft(appearanceToDraft(live))
    setNotice({ kind: 'idle' })
  }

  const restoreDefaults = (): void => {
    setDraft(defaultsDraft())
    setNotice({ kind: 'idle' })
  }

  const save = async (): Promise<void> => {
    if (form === null || saving || !canSave || built.value === null) return
    if (built.invalid.length > 0 || built.ops.length === 0) return
    const acceptedValue = built.value
    setSaving(true)
    setNotice({ kind: 'idle' })
    try {
      const accepted = await form.mutate(built.ops, snapshot.revision)
      if (accepted) {
        // Keep the staged draft equal to what was just accepted while the shared mirror catches up.
        baselineRef.current = acceptedValue
        setDraft(appearanceToDraft(acceptedValue))
        setNotice({ kind: 'saved' })
      } else {
        setNotice({ kind: 'refused' })
      }
    } catch (error) {
      setNotice({ kind: 'error', message: describeError(error) })
    } finally {
      setSaving(false)
    }
  }

  const renderNumericField = (key: NumericFieldKey): ReactNode => {
    const spec = NUMERIC_FIELDS.find(field => field.key === key)
    if (spec === undefined) return null
    const raw = draft.numbers[spec.key]
    const label = t(spec.labelKey)
    const issue = issueByField.get(spec.key)
    const rangeId = `tm-config-${spec.key}-range`
    const numberId = `tm-config-${spec.key}-number`
    const errorId = `tm-config-${spec.key}-error`
    return (
      <div key={spec.key} className={`tm-config-field${issue === undefined ? '' : ' tm-config-field--invalid'}`}>
        <div className="tm-config-field-head">
          <label className="tm-config-label" htmlFor={numberId}>{label}</label>
          <span className="tm-config-bounds">{spec.min} – {spec.max}</span>
        </div>
        <div className="tm-config-number-row">
          <input
            id={rangeId}
            className="tm-config-range"
            type="range"
            min={spec.min}
            max={spec.max}
            step={spec.step}
            value={sliderValue(spec, raw)}
            onChange={event => setNumber(spec.key, formatDraftNumber(Number(event.target.value)))}
            aria-label={t('config.rangeInput', { label })}
            disabled={!writable}
          />
          <input
            id={numberId}
            className="tm-config-number"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            spellCheck={false}
            value={raw}
            onChange={event => setNumber(spec.key, event.target.value)}
            aria-label={t('config.numberInput', { label })}
            aria-invalid={issue !== undefined}
            aria-describedby={issue === undefined ? undefined : errorId}
            disabled={!writable}
          />
        </div>
        <p className="tm-config-hint">{t(spec.hintKey)}</p>
        {issue !== undefined && <p id={errorId} className="tm-config-error">{issueMessage(issue, t)}</p>}
      </div>
    )
  }

  return (
    <section className="tm-config" aria-label={t('config.title')}>
      {header}

      <div className="tm-config-card">
        <div className="tm-config-card-head">
          <h4 className="tm-config-card-title">{t('config.section.rain')}</h4>
          <p className="tm-config-card-hint">{t('config.section.rainHint')}</p>
        </div>
        <div className="tm-config-grid">
          {NUMERIC_FIELDS.filter(spec => spec.key === 'speedScale' || spec.key === 'densityScale' || spec.key === 'glyphScale').map(spec => renderNumericField(spec.key))}
          <div className="tm-config-field">
            <label className="tm-config-label" htmlFor="tm-config-glow">{t('config.glow')}</label>
            <select
              id="tm-config-glow"
              className="tm-config-select"
              value={draft.glow}
              onChange={event => { if (isGlowSetting(event.target.value)) setGlow(event.target.value) }}
              disabled={!writable}
            >
              {GLOW_SETTINGS.map(setting => <option key={setting} value={setting}>{t(`config.glow.${setting}`)}</option>)}
            </select>
            <p className="tm-config-hint">{t('config.glowHint')}</p>
          </div>
        </div>
      </div>

      <div className="tm-config-card">
        <div className="tm-config-card-head">
          <h4 className="tm-config-card-title">{t('config.section.colors')}</h4>
          <p className="tm-config-card-hint">{t('config.section.colorsHint')}</p>
        </div>
        <div className="tm-config-colors">
          {STAGE_COLOR_MODES.map(mode => {
            const raw = draft.colors[mode]
            const normalized = normalizeHexColor(raw)
            const label = t(`config.color.${mode}`)
            const issue = issueByField.get(`color:${mode}`)
            const textId = `tm-config-color-${mode}-hex`
            const errorId = `tm-config-color-${mode}-error`
            return (
              <div key={mode} className={`tm-config-color${issue === undefined ? '' : ' tm-config-color--invalid'}`}>
                <label className="tm-config-label tm-config-color-label" htmlFor={textId}>
                  <span className={`tm-config-dot tm-config-dot--${mode}`} aria-hidden="true" />
                  {label}
                </label>
                <div className="tm-config-color-controls">
                  <input
                    className="tm-config-picker"
                    type="color"
                    value={normalized ?? live.colors[mode].toLowerCase()}
                    onChange={event => setColor(mode, event.target.value.toUpperCase())}
                    aria-label={t('config.color.pick', { label })}
                    disabled={!writable}
                  />
                  <input
                    id={textId}
                    className="tm-config-hex"
                    type="text"
                    inputMode="text"
                    autoComplete="off"
                    spellCheck={false}
                    maxLength={9}
                    value={raw}
                    onChange={event => setColor(mode, event.target.value)}
                    aria-label={t('config.colorHex', { label })}
                    aria-invalid={issue !== undefined}
                    aria-describedby={issue === undefined ? undefined : errorId}
                    disabled={!writable}
                  />
                </div>
                {issue !== undefined && <p id={errorId} className="tm-config-error">{issueMessage(issue, t)}</p>}
              </div>
            )
          })}
        </div>
      </div>

      <div className="tm-config-card">
        <div className="tm-config-card-head">
          <h4 className="tm-config-card-title">{t('config.section.grid')}</h4>
          <p className="tm-config-card-hint">{t('config.section.gridHint')}</p>
        </div>
        <div className="tm-config-grid">
          {NUMERIC_FIELDS.filter(spec => spec.key === 'waveAmplitude' || spec.key === 'waveSpeed' || spec.key === 'spacingScale').map(spec => renderNumericField(spec.key))}
        </div>
      </div>

      {!snapshot.writable && <p className="tm-config-banner tm-config-banner--warning" role="alert">{t('config.readonly')}</p>}

      <div className="tm-config-actions">
        <div className="tm-config-action-buttons">
          <button type="button" className="tm-config-button tm-config-button--primary" onClick={() => { void save() }} disabled={!canSave}>
            {saving ? t('config.saving') : t('config.save')}
          </button>
          <button type="button" className="tm-config-button" onClick={discard} disabled={!dirty || saving}>
            {t('config.discard')}
          </button>
          <button type="button" className="tm-config-button" onClick={restoreDefaults} disabled={!writable}>
            {t('config.reset')}
          </button>
        </div>
        <p className="tm-config-state" role="status" aria-live="polite">
          {notice.kind === 'saved' ? t('config.saved') : dirty ? t('config.dirty') : t('config.clean')}
        </p>
      </div>

      {notice.kind === 'refused' && <p className="tm-config-banner tm-config-banner--warning" role="alert">{t('config.refused')}</p>}
      {notice.kind === 'error' && <p className="tm-config-banner tm-config-banner--error" role="alert">{t('config.failed', { message: notice.message })}</p>}

      <p className="tm-config-footer-hint">{t('config.footerHint')}</p>
    </section>
  )
}
