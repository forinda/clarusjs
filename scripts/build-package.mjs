// Builds a published package's dist/, from its directory (pnpm build runs it there):
// 1. declarations, with their docs (editor hovers)
// 2. JavaScript without comments (package size)
// 3. /* @vite-ignore */ put back on the dynamic imports whose source has it (step 2 drops it, and Vite's dev server
//    warns about each one it can't analyze in an app that serves the file, such as clarusjs's browser runtime)
import { execSync } from 'node:child_process'
import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'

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
  writeFileSync(out, code.replaceAll(DYNAMIC, `${DYNAMIC}${IGNORE} `))
}
