// #2190: is the current public API compatible with the one last released? Both are test/api pins (the released ones
// in test/api/released/), read as modules by TypeScript's checker. For each export of an entry both have:
// - gone: a break;
// - a value (function, const, class): the new one must stand where the old one stood (new assignable to old: it
//   takes what the old took, and gives back nothing the old didn't);
// - a type: values of the old type must still fit (old assignable to new: a new required field breaks code that
//   builds one) and values of the new one must fit code written for the old (new assignable to old: a widened
//   member breaks code that reads one).
// ponytail: a name a pin reaches in another module (vite's Plugin) doesn't resolve, so it compares as any; a generic
// type with no defaults is compared at `any` arguments; and a type only returned to user code (never built by it)
// still fails the first check when it gains a required field: test/api/compat-exempt.json names those, with why.
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import ts from 'typescript6'

/** A pin's blocks: each `// Name` header and the declarations under it. */
function blocks(text: string): Map<string, string> {
  const out = new Map<string, string>()
  for (const part of text.split(/^(?=\/\/ )/m)) {
    const [head, ...rest] = part.split('\n')
    if (head?.startsWith('// ')) out.set(head.slice(3).replace(/ \(not exported here.*\)$/, (m) => ` ${m.trim()}`), rest.join('\n'))
  }
  return out
}

export function compatProblems(oldDir: string, newDir: string): string[] {
  const pins = readdirSync(oldDir).filter((f) => f.endsWith('.d.ts.txt') && !f.startsWith('generated-'))
  const files = new Map<string, string>()
  const probe: string[] = []
  const checks: { key: string; kind: 'gone' | 'value' | 'type'; a?: string; b?: string }[] = []
  const exportsOf = (text: string) => [...text.matchAll(/^export (?:declare )?(?:type|interface|function|const|let|class|enum|abstract class|namespace) ([\w$]+)(<[^=]*?>)?/gm)]
  pins.forEach((pin, i) => {
    const oldText = readFileSync(resolve(oldDir, pin), 'utf8')
    let newText: string
    try { newText = readFileSync(resolve(newDir, pin), 'utf8') } catch { checks.push({ key: pin.replace('.d.ts.txt', ''), kind: 'gone' }); return }
    files.set(`/o${i}.d.ts`, oldText)
    files.set(`/n${i}.d.ts`, newText)
    probe.push(`import type * as O${i} from './o${i}'`, `import type * as N${i} from './n${i}'`)
    const now = new Set(exportsOf(newText).map((m) => m[1]!))
    // Only what changed is compared: the checker can't relate two copies of a generic signature over conditional
    // types (defineEnv's), even when they're the same text. An export is compared when its own block changed, or when
    // a type its pin reaches (the blocks after the exports) did.
    const oldBlocks = blocks(oldText), newBlocks = blocks(newText)
    const reached = (b: Map<string, string>) => [...b].filter(([h]) => h.includes('(not exported here')).map(([h, t]) => h + t).sort().join('\n')
    const reachedChanged = reached(oldBlocks) !== reached(newBlocks)
    const seen = new Set<string>()
    for (const m of exportsOf(oldText)) {
      const name = m[1]!
      if (seen.has(name)) continue // overloads, declaration merging
      seen.add(name)
      const key = `${pin.replace('.d.ts.txt', '')}:${name}`
      if (!now.has(name)) { checks.push({ key, kind: 'gone' }); continue }
      if (!reachedChanged && oldBlocks.get(name) === newBlocks.get(name)) continue
      const isType = /^export (?:declare )?(?:type|interface)\b/.test(m[0])
      const args = m[2] ? `<${m[2].slice(1, -1).split(',').map(() => 'any').join(', ')}>` : ''
      const a = `__o_${i}_${name}`, b = `__n_${i}_${name}`
      if (isType) probe.push(`type ${a} = O${i}.${name}${args}`, `type ${b} = N${i}.${name}${args}`)
      else probe.push(`declare const ${a}: typeof O${i}.${name}`, `declare const ${b}: typeof N${i}.${name}`)
      checks.push({ key, kind: isType ? 'type' : 'value', a, b })
    }
  })
  files.set('/probe.ts', probe.join('\n') + '\nexport {}\n')
  const options: ts.CompilerOptions = { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, lib: ['lib.es2023.d.ts', 'lib.dom.d.ts'], types: [], strict: true, noEmit: true, skipLibCheck: true }
  const host = ts.createCompilerHost(options)
  const { getSourceFile, fileExists, readFile } = host
  host.fileExists = (f) => files.has(f) || fileExists(f)
  host.readFile = (f) => files.get(f) ?? readFile(f)
  host.getSourceFile = (f, v) => (files.has(f) ? ts.createSourceFile(f, files.get(f)!, v) : getSourceFile(f, v))
  const program = ts.createProgram(['/probe.ts'], options, host)
  const checker = program.getTypeChecker()
  const sf = program.getSourceFile('/probe.ts')!
  const declared = new Map<string, ts.Type>()
  for (const s of sf.statements) {
    if (ts.isTypeAliasDeclaration(s)) declared.set(s.name.text, checker.getTypeAtLocation(s.name))
    else if (ts.isVariableStatement(s)) for (const d of s.declarationList.declarations) if (ts.isIdentifier(d.name)) declared.set(d.name.text, checker.getTypeAtLocation(d.name))
  }
  const fits = (from: string, to: string) => checker.isTypeAssignableTo(declared.get(from)!, declared.get(to)!)
  const problems: string[] = []
  for (const c of checks) {
    if (c.kind === 'gone') problems.push(`${c.key}: removed`)
    else if (c.kind === 'value' && !fits(c.b!, c.a!)) problems.push(`${c.key}: the new one can't stand where the old one did (a narrowed parameter, a widened result)`)
    else if (c.kind === 'type') {
      if (!fits(c.a!, c.b!)) problems.push(`${c.key}: a value of the old type doesn't fit the new one (a new required field, a narrowed member)`)
      if (!fits(c.b!, c.a!)) problems.push(`${c.key}: a value of the new type doesn't fit code written for the old one (a widened member, a union grown)`)
    }
  }
  return problems
}
