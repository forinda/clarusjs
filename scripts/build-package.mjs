// Builds a published package's dist/, from its directory (pnpm build runs it there):
// 1. declarations, with their docs (editor hovers)
// 2. JavaScript without comments (package size)
// 3. /* @vite-ignore */ put back on the dynamic imports whose source has it (step 2 drops it, and Vite's dev server
//    warns about each one it can't analyze in an app that serves the file, such as clarusjs's browser runtime)
// 4. only the declarations an export reaches: no import can name the rest, as `exports` hides them (package size)
import { execSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

// Run as a package script, so node_modules/.bin (tsc) is on PATH; through the shell, so tsc.cmd works on Windows.
const tsc = (args) => execSync(`tsc ${args}`, { stdio: 'inherit' })

rmSync('dist', { recursive: true, force: true })
tsc('-p tsconfig.build.json --emitDeclarationOnly')
tsc('-p tsconfig.build.json --declaration false --removeComments')

const IGNORE = '/* @vite-ignore */'
// TypeScript emits `import(x)` as `import(__rewriteRelativeImportExtension(x))` under rewriteRelativeImportExtensions.
const DYNAMIC = 'import(__rewriteRelativeImportExtension('
const count = (text, part) => text.split(part).length - 1
for (const file of readdirSync('src', { recursive: true, encoding: 'utf8' })) {
  if (!file.endsWith('.ts') || file.endsWith('.d.ts')) continue
  const marked = count(readFileSync(`src/${file}`, 'utf8'), `import(${IGNORE}`)
  if (!marked) continue
  const out = `dist/${file.replace(/\.ts$/, '.js')}`
  const code = readFileSync(out, 'utf8')
  // Each dynamic import with a computed specifier must be one the source marks: fail the build rather than ship a file
  // Vite warns about, or mark an import the source didn't.
  if (count(code, DYNAMIC) !== marked || code.includes(IGNORE)) {
    throw new Error(`build-package: ${out} has ${count(code, DYNAMIC)} ${DYNAMIC}, but src/${file} marks ${marked} import(${IGNORE})`)
  }
  // The browser runtime's dynamic imports are all absolute URLs, which the helper leaves as they are: there it is the
  // identity, not about 400 B gzip in every page's loader (#919·7). Node code (plugin, serve) keeps it.
  const browser = file.replaceAll('\\', '/').startsWith('runtime/')
  const helper = /^var __rewriteRelativeImportExtension = [\s\S]*?\n};\n/m
  if (browser && !helper.test(code)) throw new Error(`build-package: ${out} has no import-rewrite helper to replace`)
  const shipped = browser ? code.replace(helper, 'var __rewriteRelativeImportExtension = (path) => path;\n') : code
  writeFileSync(out, shipped.replaceAll(DYNAMIC, `${DYNAMIC}${IGNORE} `))
}

const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
const reached = new Set()
const queue = Object.values(pkg.publishConfig?.exports ?? {}).flatMap((e) => (e.types ? [resolve(e.types)] : []))
while (queue.length) {
  const file = queue.pop()
  if (reached.has(file)) continue
  reached.add(file)
  // Relative specifiers in `from '…'`, `import '…'` and `import('…')`, as tsc writes them (`.ts` or `.js`).
  for (const [, spec] of readFileSync(file, 'utf8').matchAll(/(?:from\s+|import\s*\(\s*|import\s+)['"](\.{1,2}\/[^'"]+)['"]/g)) {
    const target = resolve(dirname(file), spec.replace(/\.[jt]s$/, '.d.ts'))
    if (existsSync(target)) queue.push(target)
  }
}
if (reached.size) {
  for (const file of readdirSync('dist', { recursive: true, encoding: 'utf8' })) {
    if (file.endsWith('.d.ts') && !reached.has(resolve('dist', file))) rmSync(join('dist', file))
  }
}
