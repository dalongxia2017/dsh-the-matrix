// Artifact smoke test for the built plugin plus the real-GUI acceptance checklist.
// It never launches a browser or mocks DeepSeek Harness: the live checks are listed for
// manual / CUA verification and recorded in docs/compatibility.md.
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const results = []

function check(name, fn) {
  try {
    fn()
    results.push({ name, ok: true })
  } catch (error) {
    results.push({ name, ok: false, message: error instanceof Error ? error.message : String(error) })
  }
}

async function checkAsync(name, fn) {
  try {
    await fn()
    results.push({ name, ok: true })
  } catch (error) {
    results.push({ name, ok: false, message: error instanceof Error ? error.message : String(error) })
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

function read(rel) {
  const file = join(root, rel)
  assert(existsSync(file), `${rel} is missing`)
  return readFileSync(file, 'utf8')
}

const pkg = JSON.parse(read('package.json'))

check('package.json manifest', () => {
  assert(pkg.name === 'dsh-the-matrix', 'unexpected package name')
  assert(pkg.type === 'module', 'package must be ESM')
  assert(pkg.main === './lib/index.js', 'main must point at ./lib/index.js')
  assert(pkg.exports?.['.'] === './lib/index.js', 'exports["."] mismatch')
  assert(pkg.exports?.['./client'] === './lib/client.js', 'exports["./client"] mismatch')
  assert(pkg.exports?.['./locale/*.json'] === './locale/*.json', 'locale export missing')
  assert(pkg.exports?.['./icon'] === './icon.svg', 'icon export missing')
  assert(pkg.dsh?.bundle?.patch === './cordis.patch.yml', 'dsh.bundle.patch mismatch')
  assert(pkg.dsh?.client?.platform === 'web', 'dsh.client.platform must be web')
  assert(Array.isArray(pkg.dsh?.client?.inject) && pkg.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-conversation'), 'dsh.client.inject must include the conversation UI package')
  assert(typeof pkg.engines?.dsh === 'string' && pkg.engines.dsh.startsWith('^0.3.0'), 'engines.dsh mismatch')
  for (const rel of ['lib', 'locale', 'docs', 'icon.svg', 'cordis.patch.yml', 'agents.md', 'README.md']) {
    assert(pkg.files.includes(rel), `files[] must include ${rel}`)
  }
})

check('cordis patch', () => {
  const patch = read('cordis.patch.yml')
  assert(/id:\s*dsh-the-matrix/.test(patch), 'patch must declare id dsh-the-matrix')
  assert(/name:\s*dsh-the-matrix/.test(patch), 'patch must declare name dsh-the-matrix')
  assert(/insert:/.test(patch), 'patch must contain an insert block')
})

await checkAsync('host bundle exports', async () => {
  const size = statSync(join(root, 'lib/index.js')).size
  assert(size > 10_000, `lib/index.js too small (${size} bytes)`)
  const mod = await import(pathToFileURL(join(root, 'lib/index.js')).href)
  // `appearance` is declared volatile so DSH can apply GUI edits to the running plugin without a
  // remount; schema resolution hands it back as a `Volatile<T>` reference read through `.get()`.
  const unwrap = value => (value !== null && typeof value === 'object' && typeof value.get === 'function' ? value.get() : value)
  assert(mod.name === 'dsh-the-matrix', 'host name mismatch')
  assert(Array.isArray(mod.inject) && mod.inject.includes('sessionProjections'), 'host inject must include sessionProjections')
  assert(typeof mod.apply === 'function', 'host apply missing')
  assert(typeof mod.Config === 'function', 'host Config schema missing')
  const config = mod.Config({})
  const appearance = unwrap(config.appearance)
  assert(typeof config.appearance?.get === 'function', 'appearance must resolve to a volatile reference')
  assert(appearance !== null && typeof appearance === 'object', 'appearance must resolve to an object')
  assert(config.quality === 'auto', 'quality default must be auto')
  assert(appearance.speedScale === 1, 'speedScale default must be 1')
  assert(appearance.densityScale === 1, 'densityScale default must be 1')
  assert(appearance.glyphScale === 1, 'glyphScale default must be 1')
  assert(!('contentGlyphRatio' in appearance), 'contentGlyphRatio must no longer be configurable')
  assert(appearance.glow === 'auto', 'glow default must be auto')
  assert(appearance.colors?.idle === '#10B981' && appearance.colors?.active === '#1E90FF', 'idle/active colour defaults mismatch')
  assert(appearance.colors?.review === '#EAB308' && appearance.colors?.error === '#E0243D', 'review/error colour defaults mismatch')
  assert(appearance.grid?.waveAmplitude === 1 && appearance.grid?.waveSpeed === 1 && appearance.grid?.spacingScale === 1, 'grid defaults must be 1')
  assert(config.motion?.reducedMotion === 'system', 'reducedMotion default must be system')
  assert(config.motion?.pauseWhenHidden === true, 'pauseWhenHidden default must be true')
  assert(config.motion?.fpsCap === 60, 'fpsCap default must be 60')
  assert(config.review?.presentation === 'floating', 'presentation default must be floating')
  assert(config.error?.detailsExpanded === false, 'detailsExpanded default must be false')
  const merged = mod.Config({ appearance: { speedScale: 1.3 }, quality: 'low' })
  const mergedAppearance = unwrap(merged.appearance)
  assert(mergedAppearance.speedScale === 1.3 && mergedAppearance.densityScale === 1, 'Config must merge partial values')
  assert(mergedAppearance.colors?.idle === '#10B981' && mergedAppearance.grid?.waveSpeed === 1, 'partial appearance overrides must keep sibling defaults')
  assert(merged.quality === 'low', 'Config must keep overrides')
})

check('client bundle wrapper', () => {
  const file = join(root, 'lib/client.js')
  assert(existsSync(file), 'lib/client.js is missing')
  const code = readFileSync(file, 'utf8')
  assert(code.length > 50_000, `lib/client.js unexpectedly small (${code.length} chars)`)
  assert(code.startsWith('window.__ModuleLoader__.load({'), 'client bundle must start with the ModuleLoader call')
  assert(code.includes('id: "dsh-the-matrix"'), 'client bundle id mismatch')
  assert(code.includes('factory(require)'), 'client bundle factory wrapper missing')
  assert(code.trimEnd().endsWith('return module.exports; }, });'), 'client bundle footer mismatch')
  assert(!code.includes('@deepseek-ai/dsh-client-ui-conversation"'), 'client bundle must not import host client packages')
  for (const needle of ['data-tm-root', 'data-conversation-composer-overlay', 'data-tm-rain', 'data-tm-panel', 'data-tm-error', 'data-tm-completion', 'data-tm-completion-body', 'data-tm-completion-reopen', 'completion.announce', 'completion.reopen', 'createCompletionLedger', 'tm-config', 'plugins.row.config', 'dsh-the-matrix#dsh-the-matrix']) {
    assert(code.includes(needle), `client bundle missing marker ${needle}`)
  }
})

check('locales', () => {
  for (const [file, expected] of [['locale/zh.json', '矩阵'], ['locale/en.json', 'Matrix']]) {
    const meta = JSON.parse(read(file))
    assert(typeof meta.meta?.title === 'string' && meta.meta.title.length > 0, `${file} meta.title missing`)
    assert(typeof meta.meta?.description === 'string' && meta.meta.description.length > 0, `${file} meta.description missing`)
    assert(meta.meta?.detail === 'docs/DETAIL.md', `${file} meta.detail must point at docs/DETAIL.md`)
    assert(JSON.stringify(meta).includes(expected), `${file} should mention ${expected}`)
  }
})

check('documentation and assets', () => {
  for (const rel of ['agents.md', 'README.md', 'docs/DETAIL.md', 'docs/compatibility.md', 'docs/screenshots/normal.png', 'LICENSE']) {
    assert(existsSync(join(root, rel)), `${rel} is missing`)
  }
  const svg = read('icon.svg')
  assert(svg.includes('<svg'), 'icon.svg must be an SVG document')
  assert(statSync(join(root, 'icon.svg')).size <= 256 * 1024, 'icon.svg exceeds 256 KiB')
  const agents = read('agents.md')
  assert(agents.includes('data-conversation-composer-overlay'), 'agents.md must document the composer overlay contract')
  const detail = read('docs/DETAIL.md')
  assert(detail.includes('待审核') && detail.includes('报错'), 'docs/DETAIL.md must describe the four semantic states')
  assert(detail.includes('完成结果') && detail.includes('CompletionPanel'), 'docs/DETAIL.md must describe the completion overlay')
})

check('workspace hygiene', () => {
  assert(!existsSync(join(root, '.probe')), '.probe/ probe directory must not ship with the plugin')
  assert(!read('README.md').includes('.probe'), 'README.md must not reference .probe/')
})

let failed = 0
for (const result of results) {
  if (result.ok) {
    console.log(`  ok   ${result.name}`)
  } else {
    failed += 1
    console.error(`  FAIL ${result.name}: ${result.message}`)
  }
}

console.log('')
console.log('Real-GUI acceptance checklist (DSH 0.3.0-rc.3 desktop, record results in docs/compatibility.md):')
for (const item of [
  'The Matrix tab appears next to the default Chat view; an idle/completed conversation shows the green stage (lattice + rain + composer).',
  'Active state (thinking / replying / calling tools / retrying): the stage turns blue and, while busy, shows the activity pill and ambient glow.',
  'Idle/completed state: deep-green stage, green lattice and green LLM-text rain; no activity pill, no caret.',
  'Rain glyphs are characters from the LLM output (not katakana); with no LLM output yet the canvas stays blank.',
  'Review state: a real pending approval / user question turns the stage yellow and shows the read-only panel.',
  'Error state: a real terminal turn failure turns the stage red and shows the error card with collapsible details.',
  'Completion overlay: while the session is busy or a tool call is the latest output, no interim text is promoted; only after the whole reply is idle and the last visible output is the settled final assistant-step does the dark-glass panel show the complete final text; Copy text, Dismiss, backdrop click and Escape work, the View result button reopens that same result without auto-reopening, switching to Chat or another session and back restores the same result (or its reopen entry), and restarting the page does not replay an old result.',
  'Transitions between states animate without hard cuts; reduced motion falls back to a static frame.',
  'Plugins page -> The Matrix row shows a Configure control and a configuration page with rain size/speed/density/glow, four state colours and laser-grid amplitude/speed/spacing controls.',
  'Saving a configuration edit persists it in the profile patch and updates the running The Matrix view live (no reload); Discard and Restore defaults behave as labelled.',
]) {
  console.log(`  [ ] ${item}`)
}

if (failed > 0) {
  console.error(`\n[e2e] ${failed} check(s) failed`)
  process.exitCode = 1
} else {
  console.log(`\n[e2e] ${results.length} artifact checks passed`)
}
