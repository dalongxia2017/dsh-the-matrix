// Dependency-free lint gate for dsh-the-matrix.
// It enforces the non-negotiable rules in agents.md that a type checker cannot see.
import { readdir, readFile } from 'node:fs/promises'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const roots = ['src', 'tests', 'scripts']
const skipDirs = new Set(['.probe', 'lib', 'node_modules', 'docs', '.git'])

async function* walk(dir) {
  let entries
  try {
    entries = await readdir(dir, { withFileTypes: true })
  } catch {
    return
  }
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (skipDirs.has(entry.name)) continue
      yield* walk(join(dir, entry.name))
    } else if (/\.(ts|tsx|mjs|cjs|js)$/.test(entry.name)) {
      yield join(dir, entry.name)
    }
  }
}

const rules = [
  { id: 'no-explicit-any', re: /(:|as|<)\s*any\b/, message: 'explicit any is forbidden; use unknown + narrowing' },
  { id: 'no-ts-ignore', re: /@ts-(ignore|nocheck|expect-error)/, message: 'do not silence the type checker' },
  { id: 'no-eslint-disable', re: /eslint-disable/, message: 'do not carry lint suppressions' },
  { id: 'no-debugger', re: /\bdebugger\b/, message: 'remove debugger statements' },
  { id: 'no-eval', re: /\beval\s*\(|new Function\s*\(/, message: 'dynamic code evaluation is forbidden' },
  { id: 'no-document-body', re: /document\.(body|head)\b/, message: 'never touch host document.body / document.head' },
  { id: 'no-dangerous-html', re: /dangerouslySetInnerHTML/, message: 'raw HTML injection is forbidden' },
  { id: 'no-host-client-import', re: /from\s+['"]@deepseek-ai\/dsh-client-/, message: 'client plugins must not import host client packages' },
  { id: 'no-tabs', re: /^\t/m, message: 'indent with two spaces, never tabs' },
  { id: 'no-trailing-space', re: /[ \t]+$/m, message: 'trailing whitespace' },
]

const problems = []
let files = 0
for (const dir of roots) {
  for await (const file of walk(join(root, dir))) {
    files += 1
    const text = await readFile(file, 'utf8')
    const rel = relative(root, file).replaceAll('\\', '/')
    if (rel === 'scripts/lint.mjs') continue
    const lines = text.split('\n')
    for (const rule of rules) {
      if (rule.id === 'no-tabs' || rule.id === 'no-trailing-space') {
        if (rule.re.test(text)) problems.push(`${rel}: ${rule.message}`)
        continue
      }
      // rules that are line-oriented so the report is actionable
      const isSingle = rule.id !== 'no-ts-ignore' && rule.id !== 'no-eslint-disable'
      if (isSingle) {
        lines.forEach((line, index) => {
          if (rule.re.test(line)) problems.push(`${rel}:${index + 1}: ${rule.message}`)
        })
      } else if (rule.re.test(text)) {
        problems.push(`${rel}: ${rule.message}`)
      }
    }
    if (rel.startsWith('src/') && /console\.(log|debug|info|trace)\(/.test(text)) {
      problems.push(`${rel}: console output is not allowed in src (use UI state instead)`)
    }
    if (!text.endsWith('\n')) problems.push(`${rel}: file must end with a newline`)
  }
}

if (problems.length > 0) {
  console.error(`[lint] ${problems.length} problem(s) in ${files} files:`)
  for (const problem of problems) console.error('  - ' + problem)
  process.exit(1)
}
console.log(`[lint] ok — ${files} files checked`)
