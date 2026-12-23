// #1110 stage 1: the ```ts and ```js code (and bare code, see examplesIn) in the @example JSDoc of the published packages type-checks against their
// public entry points. Each example becomes a module: its imports stay at the top, the rest goes in a function body,
// and the public names it mentions without importing them are imported from the package's entry points (the entry
// that declares the documented export first). Examples are snippets: their imports of the reader's own modules
// (`./stores/cart.ts`, `express`: anything but clarusjs's) are not errors, nor the names PLACEHOLDERS leaves to the
// reader (`count`, `toast`), and PROVIDED types what the plugins they assume provide (`app.db`). Any other undeclared name is, such as
// a misspelt export, and so is a wrong signature or option.
// Stage 2: an example fenced ```ts run (or ```js run) also runs, in Node: no DOM, no network. A line ending in
// `// => value` asserts what it evaluates to (deep equality): `attrValue('href', '/docs') // => '/docs'`.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import ts from 'typescript6' // TypeScript 7 has no JavaScript API yet
import { expect, test } from 'vitest'

const packagesDir = resolve(import.meta.dirname, '../..')
const slash = (p: string) => p.replace(/\\/g, '/')
/** Published packages with TypeScript sources and @example docs. */
const packages = ['clarusjs', 'content', 'ui-primitives']

/** The names each file's examples leave to the reader (the reader's own data and helpers), not imported or declared. */
const PLACEHOLDERS: Record<string, string[]> = {
  'clarusjs/src/compiler/components.ts': ['files', 'libraries'],
  'clarusjs/src/compiler/icon.ts': ['file', 'source'],
  'clarusjs/src/compiler/errors.ts': ['file', 'report', 'source'],
  'clarusjs/src/compiler/index.ts': ['source'],
  'clarusjs/src/compiler/lint.ts': ['source'],
  'clarusjs/src/compiler/parse.ts': ['source'],
  'clarusjs/src/fetch/index.ts': ['body', 'file', 'id', 'Item', 'page', 'percent', 'Row', 'rows', 'sent', 'signedUrl', 'title', 'toast', 'User'],
  'clarusjs/src/icons.ts': ['data'],
  'clarusjs/src/plugin-testing.ts': ['myPlugin'],
  'clarusjs/src/runtime/attrs.ts': ['active', 'c'],
  'clarusjs/src/runtime/env.ts': ['tick'],
  'clarusjs/src/runtime/navigation.ts': ['analytics', 'confirmLeave', 'dirty', 'input', 'link', 'post', 'report', 'signedIn'],
  'clarusjs/src/runtime/signals.ts': ['count', 'delay', 'first', 'last', 'log', 'page', 'query', 'tick', 'width'],
  'clarusjs/src/server/endpoint.ts': ['rename', 'signupSchema', 'storage', 'talks', 'users'],
  'clarusjs/src/server/handler.ts': ['db', 'isAdmin', 'listItemsFor', 'save', 'Sentry', 'sessions', 'userFrom'],
  'clarusjs/src/server/views.ts': ['getWidgets'],
  'clarusjs/src/vite/node.ts': ['handler'],
  'ui-primitives/src/transition.ts': ['el'],
}
/** What the plugins the examples assume provide, typed as a plugin types them (examples/notes-plugin). */
const PROVIDED = `declare module 'clarusjs/runtime' { interface App { analytics: { track(event: string): void } } }
declare module 'clarusjs/server' {
  interface App { db: { query(sql: string): Promise<{ rows: unknown[] }> } }
  interface Locals { supabase: unknown }
}
export {}
`
/** "Cannot find name 'x'" (2304, 2552 with a suggestion, 18004 as `{ x }`) for one of the file's PLACEHOLDERS. */
const placeholder = (d: ts.Diagnostic, where: string) => [2304, 2552, 18004].includes(d.code)
  && (PLACEHOLDERS[where.split(':')[0]!] ?? []).includes(/'([^']+)'/.exec(ts.flattenDiagnosticMessageText(d.messageText, '\n'))?.[1] ?? '')
/** An import of the reader's own module: a relative path, or a package that isn't clarusjs or @clarusjs/*. */
const readersImport = (d: ts.Diagnostic) => (d.code === 2307 || d.code === 2792)
  && /'(?!clarusjs['/]|@clarusjs\/)[^']+'/.test(ts.flattenDiagnosticMessageText(d.messageText, '\n'))

type Example = { where: string; dir: string; lang: 'ts' | 'js'; code: string; run?: true }

/** Every example in a package's src (not its tests' fixtures). */
function examples(pkg: string): Example[] {
  const dir = slash(resolve(packagesDir, pkg))
  return readdirSync(resolve(dir, 'src'), { recursive: true, encoding: 'utf8' })
    .filter((name) => name.endsWith('.ts') && !name.endsWith('.d.ts'))
    .flatMap((name) => examplesIn(readFileSync(resolve(dir, 'src', name), 'utf8'), `${pkg}/src/${slash(name)}`, dir))
}

/**
 * A file's examples: each ```ts / ```js fence inside an @example, or the whole @example when it has no fence (a bare
 * one), unless it starts with `<` or `@` (a template). Other fences (```tscl, ```sh) are skipped, and so is
 * ```ts no-check, the opt-out for TypeScript that is deliberately not a module (none yet).
 */
function examplesIn(source: string, file: string, dir: string): Example[] {
  const text = source.replace(/\r\n/g, '\n') // a checkout with CRLF line endings
  const out: Example[] = []
  const at = (doc: RegExpExecArray | RegExpMatchArray, code: string) =>
    `${file}:${text.slice(0, doc.index! + doc[0].indexOf(code.split('\n')[0]!)).split('\n').length}`
  for (const doc of text.matchAll(/\/\*\*[\s\S]*?\*\//g)) {
    const lines = doc[0].split('\n').map((l) => l.replace(/^\s*\/?\*{1,2}\/?(?: ?)/, ''))
    const body = lines.join('\n')
    for (const ex of body.matchAll(/@example\b([\s\S]*?)(?=\n@\w|$)/g)) {
      if (!ex[1]!.includes('```')) {
        const code = ex[1]!.replace(/^[ \t]*\n/, '').trimEnd()
        if (code.trim() && !/^\s*[<@]/.test(code)) out.push({ where: at(doc, code), dir, lang: 'ts', code })
        continue
      }
      for (const fence of ex[1]!.matchAll(/```(ts|typescript|js|javascript)( run)?\n([\s\S]*?)```/g)) {
        out.push({ where: at(doc, fence[3]!), dir, lang: fence[1]!.startsWith('t') ? 'ts' : 'js', code: fence[3]!, ...(fence[2] ? { run: true as const } : {}) })
      }
    }
  }
  return out
}

const options: ts.CompilerOptions = {
  target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler,
  lib: ['lib.es2023.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts'], types: ['node'], strict: true, noImplicitAny: false,
  skipLibCheck: true, allowImportingTsExtensions: true, allowJs: true, checkJs: true, noEmit: true,
}

/** Public names → the entry point to import them from, per package directory (documented file's entry first). */
function publicNames(dirs: string[]) {
  const roots: { dir: string; entry: string; file: string }[] = []
  for (const dir of dirs) {
    const pkg = JSON.parse(readFileSync(resolve(dir, 'package.json'), 'utf8'))
    for (const [key, path] of Object.entries(pkg.exports as Record<string, string>)) {
      if (key.includes('*')) continue
      roots.push({ dir, entry: pkg.name + key.slice(1), file: slash(resolve(dir, path)) })
    }
    if (pkg.name === '@clarusjs/ui-primitives') { // `./*.js` → each behaviour's own file
      for (const f of readdirSync(resolve(dir, 'src'))) if (f.endsWith('.ts') && f !== 'index.ts') roots.push({ dir, entry: `${pkg.name}/${f.replace(/\.ts$/, '.js')}`, file: slash(resolve(dir, 'src', f)) })
    }
  }
  const program = ts.createProgram(roots.map((r) => r.file), options)
  const checker = program.getTypeChecker()
  const out = new Map<string, Map<string, { entry: string; file: string }[]>>()
  for (const r of roots) {
    const names = out.get(r.dir) ?? new Map<string, { entry: string; file: string }[]>()
    out.set(r.dir, names)
    const sym = checker.getSymbolAtLocation(program.getSourceFile(r.file)!)
    for (const ex of sym ? checker.getExportsOfModule(sym) : []) {
      if (ex.name === 'default') continue
      const target = ex.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(ex) : ex
      const file = slash(target.declarations?.[0]?.getSourceFile().fileName ?? '')
      names.set(ex.name, [...(names.get(ex.name) ?? []), { entry: r.entry, file }])
    }
  }
  return { names: out, program }
}

/**
 * An example as a module: its imports (and `declare module` blocks: an app's augmentation, seen by the other examples
 * as by its code) at the top, the public names it uses without importing them imported, the rest in `__cl_example()`.
 * `expect` set: each `expr // => value` line becomes `expect(expr, value, line)`, for running.
 */
function moduleOf(ex: Example, names: ReturnType<typeof publicNames>['names'], expect?: string): string {
  const top: string[] = []
  const rest: string[] = []
  let inModule = false
  for (const l of ex.code.split('\n')) {
    if (/^declare module\b/.test(l)) inModule = true
    if (inModule || /^import\b/.test(l)) top.push(l)
    else rest.push(l.replace(/^export (default )?/, ''))
    if (inModule && /^}/.test(l)) inModule = false
  }
  const imports = top.filter((l) => /^import\b/.test(l))
  const bound = new Set(imports.flatMap((l) => [...l.replace(/\bfrom\s*['"].*$/, '').matchAll(/[A-Za-z_$][\w$]*/g)].map((m) => m[0])))
  const source = slash(resolve(packagesDir, ex.where.split(':')[0]!))
  const add: string[] = []
  for (const [name, at] of names.get(ex.dir) ?? []) {
    if (bound.has(name) || !new RegExp(`(?<![\\w$.])${name.replace(/\$/g, '\\$')}(?![\\w$])`).test(rest.join('\n'))) continue
    const pick = at.find((a) => a.file === source) ?? at[0]!
    add.push(`import { ${name} } from '${pick.entry}'`)
  }
  const body = expect ? rest.map((l, n) => {
    const m = /^(\s*)(.+?)\s*\/\/ => (.+)$/.exec(l)
    return m ? `${m[1]}${expect}(${m[2]!.replace(/;$/, '')}, ${m[3]}, ${JSON.stringify(`line ${n + 1}: ${m[2]}`)})` : l
  }) : rest
  return [...top, ...add, `export async function __cl_example(${expect ?? ''}${expect && ex.lang === 'ts' ? ': (got: unknown, want: unknown, line: string) => void' : ''}) {`, ...body, `}`, ''].join('\n')
}

/** Each example as a module: "where: message" for every diagnostic but a placeholder or a relative import. */
function check(list: Example[]): string[] {
  const { names, program: entries } = publicNames([...new Set(list.map((e) => e.dir))])
  const files = new Map<string, { text: string; where: string; source: string }>()
  list.forEach((ex, i) => {
    files.set(slash(resolve(ex.dir, `__cl_example_${i}.${ex.lang}`)), { text: moduleOf(ex, names), where: ex.where, source: ex.code })
  })
  const provided = slash(resolve(packagesDir, 'clarusjs/__cl_examples_provided.ts'))
  const host = ts.createCompilerHost(options)
  const { fileExists, readFile } = host
  host.fileExists = (f) => files.has(slash(f)) || slash(f) === provided || fileExists(f)
  host.readFile = (f) => files.get(slash(f))?.text ?? (slash(f) === provided ? PROVIDED : readFile(f))
  const program = ts.createProgram([...files.keys(), provided], options, host, entries) // reuses the entries' parsed files
  const out: string[] = []
  for (const [file, ex] of files) {
    for (const d of ts.getPreEmitDiagnostics(program, program.getSourceFile(file))) {
      if (d.file && slash(d.file.fileName) !== file) continue
      if (placeholder(d, ex.where) || readersImport(d)) continue
      const line = d.file && d.start !== undefined ? d.file.getLineAndCharacterOfPosition(d.start).line : 0
      out.push(`${ex.where}: TS${d.code} ${ts.flattenDiagnosticMessageText(d.messageText, ' ')} (example line: ${d.file?.text.split('\n')[line]?.trim()})`)
    }
  }
  return out
}

test('an example that misuses the API is reported', () => {
  const dir = slash(resolve(packagesDir, 'clarusjs'))
  const content = slash(resolve(packagesDir, 'content'))
  const broken = [
    { where: 'clarusjs/src/runtime/signals.ts:1', dir, lang: 'ts' as const, code: 'const n = state(1)\nn.set("one")\nn.push(2)' },
    { where: 'content/src/index.ts:159', dir: content, lang: 'ts' as const, code: "slugfy('Getting started!')" }, // for slugify
    { where: 'clarusjs/src/runtime/signals.ts:2', dir, lang: 'ts' as const, code: "import { state } from 'clarusjs/runtim'\nstate(1)" },
  ]
  const problems = check(broken)
  expect(problems.join('\n')).toMatch(/TS2345 .*"one"/) // a string for a number
  expect(problems.join('\n')).toMatch(/TS2339 .*'push'/) // no such method
  expect(problems.join('\n')).toMatch(/content\/src\/index\.ts:159: TS2304 .*'slugfy'/) // a misspelt export
  expect(problems.join('\n')).toMatch(/signals\.ts:2: TS2307 .*'clarusjs\/runtim'/) // a misspelt entry point
  expect(problems).toHaveLength(4)
}, 60_000)

test('bare examples are checked, templates and opt-outs are not', () => {
  const dir = slash(resolve(packagesDir, 'clarusjs'))
  const doc = (example: string) => `/**\n * x\n * @example\n${example.split('\n').map((l) => ` * ${l}`).join('\n')}\n * @see y\n */\nexport const x = 1\n`
  const found = (example: string) => examplesIn(doc(example), 'clarusjs/src/x.ts', dir).map((e) => [e.where, e.code])
  expect(found("state(1).set('a')")).toEqual([['clarusjs/src/x.ts:4', "state(1).set('a')"]])
  expect(found('<p>{{ x }}</p>')).toEqual([])
  expect(found('@if (open) { <p /> }')).toEqual([])
  expect(found('```ts no-check\nnot a module\n```')).toEqual([])
  expect(found('```tscl\n<p />\n```\n```ts\nconst a = 1\n```')).toEqual([['clarusjs/src/x.ts:8', 'const a = 1\n']])
})

test('the @example code in the published packages type-checks against their public API', () => {
  const list = packages.flatMap(examples)
  expect(list.length).toBeGreaterThan(90) // 94: 65 fenced, 29 bare
  expect(check(list)).toEqual([])
}, 60_000)

/** Each entry point (`@clarusjs/content`, `clarusjs/runtime`) → its source file, from the packages' exports. */
function entryFiles(dirs: string[]): Map<string, string> {
  const out = new Map<string, string>()
  for (const dir of dirs) {
    const pkg = JSON.parse(readFileSync(resolve(dir, 'package.json'), 'utf8'))
    for (const [key, path] of Object.entries(pkg.exports as Record<string, string>)) if (!key.includes('*') && typeof path === 'string') out.set(pkg.name + key.slice(1), slash(resolve(dir, path)))
  }
  return out
}

// Stage 2: each ```ts run example, written as a module beside the tests (vitest's aliases resolve the entry points)
// and run. Its `// => value` lines are its assertions.
async function run(ex: Example, names: ReturnType<typeof publicNames>['names'], n: number): Promise<string[]> {
  const dir = resolve(import.meta.dirname, '.tmp')
  mkdirSync(dir, { recursive: true })
  const file = resolve(dir, `example-${process.pid}-${n}.${ex.lang}`)
  // Each entry point as its source file, so any package's example runs from here
  let text = moduleOf(ex, names, '__cl_expect')
  for (const [entry, path] of entryFiles([ex.dir])) text = text.split(`from '${entry}'`).join(`from '${path}'`)
  writeFileSync(file, text)
  const failed: string[] = []
  const same = (got: unknown, want: unknown, line: string) => {
    try { expect(got).toEqual(want) } catch { failed.push(`${ex.where}: ${line}: got ${JSON.stringify(got)}, not ${JSON.stringify(want)}`) }
  }
  try {
    await (await import(/* @vite-ignore */ file)).__cl_example(same)
  } catch (err) {
    failed.push(`${ex.where}: threw ${(err as Error).message}`)
  }
  return failed
}

test('a run example fails on a wrong `// =>` value, and on throwing', async () => {
  const dir = slash(resolve(packagesDir, 'clarusjs'))
  const { names } = publicNames([dir])
  const ex = (code: string): Example => ({ where: 'clarusjs/src/runtime/attrs.ts:1', dir, lang: 'ts', code, run: true })
  expect(await run(ex("attrValue('href', '/docs') // => '/docs'\nclassValue(['a', { b: true }]) // => 'a b'"), names, 0)).toEqual([])
  expect(await run(ex("classValue(['a']) // => 'b'"), names, 1)).toEqual([`clarusjs/src/runtime/attrs.ts:1: line 1: classValue(['a']): got "a", not "b"`])
  expect((await run(ex("throw new Error('no')"), names, 2))[0]).toMatch(/threw no/)
}, 60_000)

test('the run examples run, and their `// =>` values hold', async () => {
  const list = packages.flatMap(examples)
  const runnable = list.filter((e) => e.run)
  expect(runnable.length).toBeGreaterThanOrEqual(8)
  // A `// =>` line only means something in an example that runs
  expect(list.filter((e) => !e.run && /\/\/ => /.test(e.code)).map((e) => e.where)).toEqual([])
  const { names } = publicNames([...new Set(runnable.map((e) => e.dir))])
  const failed: string[] = []
  for (const [i, ex] of runnable.entries()) failed.push(...await run(ex, names, 100 + i))
  expect(failed).toEqual([])
}, 60_000)
