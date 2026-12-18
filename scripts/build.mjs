// Build script for dsh-the-matrix.
//   node scripts/build.mjs          one-shot build
//   node scripts/build.mjs --watch  rebuild on change (never starts a server)
//
// The script drives the native esbuild CLI with inherited stdio instead of the esbuild JS
// service API: some confined sandboxes allow spawning a binary but forbid the extra pipes
// the service protocol needs. The produced artifacts are identical.
import { spawn, spawnSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { mkdir, readFile, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const pkg = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'))
const watch = process.argv.includes('--watch')
const outdir = resolve(root, 'lib')

function locateEsbuildBinary() {
  const platformPkg = `@esbuild/${process.platform}-${process.arch}`
  const candidate = process.platform === 'win32' ? `${platformPkg}/esbuild.exe` : `${platformPkg}/bin/esbuild`
  const bases = [resolve(root, 'node_modules/esbuild/lib/main.js')]
  // pnpm keeps the platform package as a sibling of esbuild inside its virtual store, not
  // reachable from a flat node_modules walk on Windows junctions.
  try {
    const store = resolve(root, 'node_modules/.pnpm')
    for (const entry of readdirSync(store)) {
      if (entry.startsWith('esbuild@')) bases.push(resolve(store, entry, 'node_modules/esbuild/lib/main.js'))
    }
  } catch {
    // not a pnpm layout — the flat candidates are enough
  }
  bases.push(resolve(root, 'package.json'))
  let lastError
  for (const base of bases) {
    try {
      return createRequire(base).resolve(candidate)
    } catch (error) {
      lastError = error
    }
  }
  throw lastError ?? new Error('cannot locate the esbuild binary')
}

const banner = [
  'window.__ModuleLoader__.load({ id: ' + JSON.stringify(pkg.name) + ', factory(require) {',
  ' const module = { exports: {} }; const exports = module.exports;',
].join('')
const footer = ['return module.exports; }, });'].join('')

/** Client bundle: a CommonJS factory handed to the DSH client module loader. */
function clientArgs() {
  return [
    '--bundle',
    '--format=cjs',
    '--platform=browser',
    '--target=es2020',
    '--jsx=automatic',
    '--charset=utf8',
    '--legal-comments=none',
    '--log-level=info',
    '--external:react',
    '--external:react/jsx-runtime',
    '--loader:.css=text',
    '--banner:js=' + banner,
    '--footer:js=' + footer,
    '--outfile=' + resolve(outdir, 'client.js'),
    resolve(root, 'src/client/index.tsx'),
  ]
}

/** Host bundle: plain Node ESM. schemastery is bundled so the artifact is self-contained. */
function hostArgs() {
  return [
    '--bundle',
    '--format=esm',
    '--platform=node',
    '--target=node20',
    '--charset=utf8',
    '--legal-comments=none',
    '--log-level=info',
    '--outfile=' + resolve(outdir, 'index.js'),
    resolve(root, 'src/index.ts'),
  ]
}

const binary = locateEsbuildBinary()
await mkdir(outdir, { recursive: true })

if (!watch) {
  await rm(resolve(outdir, 'client.js'), { force: true })
  await rm(resolve(outdir, 'index.js'), { force: true })
  for (const args of [clientArgs(), hostArgs()]) {
    const result = spawnSync(binary, args, { stdio: 'inherit', cwd: root })
    if (result.error !== undefined) throw result.error
    if (result.status !== 0) {
      console.error('[build] esbuild exited with code ' + String(result.status))
      process.exit(result.status ?? 1)
    }
  }
  console.log('[build] lib/client.js + lib/index.js written')
} else {
  for (const args of [clientArgs(), hostArgs()]) {
    const child = spawn(binary, [...args, '--watch'], { stdio: 'inherit', cwd: root })
    child.on('exit', code => process.exit(code ?? 0))
  }
  console.log('[build] watching src/** for changes — no server is started; reload DSH to pick up artifacts')
}
