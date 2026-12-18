import { test } from 'node:test'
import assert from 'node:assert/strict'
import zhCN from '../../src/client/i18n/zh-CN.ts'
import enUS from '../../src/client/i18n/en-US.ts'
import {
  createLiveTranslator,
  createLocaleStore,
  createTranslator,
  DEFAULT_LOCALE,
  detectLocale,
  isLocale,
  LOCALE_STORAGE_KEY,
  LOCALES,
  translate,
  type Locale,
  type LocaleStorageLike,
} from '../../src/client/i18n/index.ts'

interface MemoryStorage extends LocaleStorageLike {
  readonly values: Map<string, string>
}

function memoryStorage(initial: Record<string, string> = {}): MemoryStorage {
  const values = new Map<string, string>(Object.entries(initial))
  return {
    values,
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value)
    },
  }
}

test('both dictionaries expose the same keys and the language switch copy', () => {
  assert.deepEqual(Object.keys(zhCN).sort(), Object.keys(enUS).sort())
  for (const key of ['config.language', 'config.language.zh-CN', 'config.language.en-US']) {
    assert.equal(typeof zhCN[key], 'string')
    assert.equal(typeof enUS[key], 'string')
  }
  assert.equal(zhCN['config.title'], 'The Matrix · 外观配置')
  assert.equal(zhCN['config.save'], '保存并应用')
  assert.notEqual(zhCN['config.subtitle'], enUS['config.subtitle'])
})

test('detectLocale is Chinese-first and honours only a valid saved preference', () => {
  assert.equal(DEFAULT_LOCALE, 'zh-CN')
  assert.deepEqual([...LOCALES], ['zh-CN', 'en-US'])
  assert.equal(detectLocale(null), 'zh-CN')
  assert.equal(detectLocale(memoryStorage()), 'zh-CN')
  assert.equal(detectLocale(memoryStorage({ [LOCALE_STORAGE_KEY]: 'en-US' })), 'en-US')
  assert.equal(detectLocale(memoryStorage({ [LOCALE_STORAGE_KEY]: 'zh-CN' })), 'zh-CN')
  assert.equal(detectLocale(memoryStorage({ [LOCALE_STORAGE_KEY]: 'fr-FR' })), 'zh-CN')
  const broken: LocaleStorageLike = {
    getItem: () => {
      throw new Error('storage blocked')
    },
    setItem: () => undefined,
  }
  assert.equal(detectLocale(broken), 'zh-CN')
})

test('createLocaleStore switches language, persists it and notifies subscribers', () => {
  const storage = memoryStorage()
  const store = createLocaleStore(storage)
  assert.equal(store.get(), 'zh-CN')
  assert.equal(isLocale(store.get()), true)

  const seen: Locale[] = []
  const unsubscribe = store.subscribe(() => seen.push(store.get()))
  store.set('en-US')
  store.set('en-US')
  store.set('zh-CN')
  store.set('zh-CN')
  unsubscribe()
  store.set('en-US')

  assert.deepEqual(seen, ['en-US', 'zh-CN'])
  assert.equal(store.get(), 'en-US')
  assert.equal(storage.values.get(LOCALE_STORAGE_KEY), 'en-US')
  assert.equal(detectLocale(storage), 'en-US')
})

test('a fresh store restores the remembered language and tolerates a broken storage', () => {
  const storage = memoryStorage({ [LOCALE_STORAGE_KEY]: 'en-US' })
  assert.equal(createLocaleStore(storage).get(), 'en-US')
  assert.equal(createLocaleStore(null).get(), 'zh-CN')

  const throwing: LocaleStorageLike = {
    getItem: () => null,
    setItem: () => {
      throw new Error('quota exceeded')
    },
  }
  const store = createLocaleStore(throwing)
  let calls = 0
  store.subscribe(() => {
    calls += 1
  })
  store.set('en-US')
  assert.equal(store.get(), 'en-US')
  assert.equal(calls, 1)
})

test('invalid language values are ignored at runtime', () => {
  const storage = memoryStorage()
  const store = createLocaleStore(storage)
  store.set('fr-FR' as Locale)
  assert.equal(store.get(), 'zh-CN')
  assert.equal(storage.values.size, 0)
  assert.equal(isLocale('en-US'), true)
  assert.equal(isLocale('en'), false)
  assert.equal(isLocale(undefined), false)
})

test('the live translator follows the store so a language switch re-renders with new copy', () => {
  const store = createLocaleStore(memoryStorage())
  const t = createLiveTranslator(store)
  assert.equal(t('config.title'), 'The Matrix · 外观配置')
  assert.equal(t('config.language.en-US'), 'English')
  store.set('en-US')
  assert.equal(t('config.title'), 'The Matrix · Appearance')
  assert.equal(t('config.language.zh-CN'), '中文')
  store.set('zh-CN')
  assert.equal(t('config.title'), 'The Matrix · 外观配置')
})

test('translators keep placeholder interpolation and fallback order', () => {
  const zh = createTranslator('zh-CN')
  const en = createTranslator('en-US')
  assert.equal(zh('config.save'), '保存并应用')
  assert.equal(en('config.save'), 'Save & apply')
  assert.equal(translate('zh-CN', 'config.failed', { message: '网络中断' }), '保存失败：网络中断')
  assert.equal(translate('zh-CN', 'config.invalidNumber', { label: '雨速倍率', min: 0.5, max: 1.5 }), '雨速倍率 需要 0.5–1.5 之间的数字')
  assert.equal(translate('en-US', 'does.not.exist'), 'does.not.exist')
})
