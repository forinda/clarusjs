// Renaming a component's prop (#878 P3/P4): an `@input`, a `defModel()`/`@model`, or a `defProps<T>()` key. TypeScript
// can't (an input is two of its symbols at one place in the source, the Inputs member and the local the template reads,
// and the mapper gives the local no rename), so this does it: the declaration, the reads in the component (`props.x`, and
// the local `x` where it has one), and the attribute at every place the component is used (`x="…"`, `[x]`, `[(x)]`), in
// every project of the workspace. From any of them: the declaration, a read, or an attribute on a component's tag.
// ponytail: TypeScript 7.1's own rename still answers at a read (a verbatim span), renaming that place only, and the
// editor shows one of the two. The upgrade: map the reads of an input hover-only too, once the mapper can tell them.
import type { Range, TextEdit, WorkspaceEdit } from '@volar/language-service'
import { URI } from 'vscode-uri'
import { scan, tagEnd, tagsIn } from './blank.ts'
import { contextAt } from './context.ts'
import { positionAt } from './positions.ts'
import type { Project } from './project.ts'
import { namesImport } from './tag-names.ts'

const IDENT = /^[A-Za-z_$][\w$]*$/
type Prop = { file: string; name: string; at: number }
type Parsed = NonNullable<ReturnType<Project['componentAt']>>
type Input = Parsed['inputs'][number]
/** A read of the prop: where its name is, and `key` for a shorthand property ({ name }), which keeps its key. */
type Read = { at: number; key?: true }

/** The prop the cursor names, and where its name is in `text`: undefined when it names none. */
export function propAt(project: Project, path: string, text: string, offset: number): Prop | undefined {
  const parsed = project.componentAt(path)
  const word = wordAt(text, offset)
  // On a component's attribute: the component's prop, named whole (not the data of data-testid)
  const ctx = contextAt(text, offset)
  if (ctx.kind === 'attr-name') {
    const m = /^(\[\(|\[)?([A-Za-z_$][\w$]*)(\)\]|\])?(?=[\s=/>]|$)/.exec(text.slice(ctx.start))
    const imp = m && project.importsOf(path).find((i) => namesImport(ctx.tag, i.name))
    const at = m ? ctx.start + (m[1]?.length ?? 0) : -1
    if (!imp?.target || offset < at || offset > at + m![2]!.length) return undefined
    return project.componentAt(imp.target)?.inputs.some((i) => i.name === m![2]) ? { file: imp.target, name: m![2]!, at } : undefined
  }
  if (!parsed || !word) return undefined
  const input = parsed.inputs.find((i) => i.name === word.text)
  if (!input || !IDENT.test(input.name)) return undefined
  // Its declaration (a quoted key's name is inside its quotes), where a pattern binds it, or a read
  const places = [nameAt(text, input.nameStart), input.bindingStart, defaultKeyAt(text, input), ...reads(parsed, text, input.name).map((r) => r.at)]
  return places.includes(word.start) ? { file: path, name: input.name, at: word.start } : undefined
}

/** The edits renaming `prop` to `newName`: in its component and wherever it's used, in each of `projects`. */
export function propRenameEdits(projects: Project[], prop: Prop, newName: string, open: { path: string; text: string }): WorkspaceEdit | undefined {
  if (!IDENT.test(newName)) return undefined
  const textOf = (p: Project, file: string) => (file === open.path ? open.text : p.textOf(file))
  const changes: Record<string, TextEdit[]> = {}
  const add = (file: string, text: string, starts: (number | Read)[], length: number) => {
    const uri = URI.file(file).toString()
    const seen = new Set((changes[uri] ?? []).map((e) => `${e.range.start.line}:${e.range.start.character}`))
    for (const s of starts) {
      const { at, key } = typeof s === 'number' ? { at: s, key: undefined } : s
      const range: Range = { start: positionAt(text, at), end: positionAt(text, at + length) }
      if (seen.has(`${range.start.line}:${range.start.character}`)) continue
      seen.add(`${range.start.line}:${range.start.character}`)
      ;(changes[uri] ??= []).push({ range, newText: key ? `${prop.name}: ${newName}` : newName })
    }
  }
  // The component's project: the one holding its text (an open buffer), not one that would read it from disk
  const owner = projects.find((p) => p.textOf(prop.file) !== undefined && p.componentAt(prop.file)) ?? projects.find((p) => p.componentAt(prop.file))
  const parsed = owner?.componentAt(prop.file)
  const text = owner && textOf(owner, prop.file)
  const input = parsed?.inputs.find((i) => i.name === prop.name)
  if (!parsed || !text || !input) return undefined
  const own = [nameAt(text, input.nameStart), ...[input.bindingStart, defaultKeyAt(text, input)].filter((x) => x !== undefined)]
  // The parse is the last good one: after an edit that doesn't parse, its offsets may not be this text's
  if (own.some((at) => text.slice(at, at + prop.name.length) !== prop.name)) return undefined
  // ponytail: by text, not scope: a name declared again (a parameter, an @for item, a local) declines the rename
  if (shadowed(parsed, text, input)) return undefined
  add(prop.file, text, [...own, ...reads(parsed, text, prop.name)], prop.name.length)
  // Where it's used: the attribute on each tag of an import of this component
  for (const p of projects) {
    for (const file of new Set([...p.importersOf(prop.file), ...p.files().filter((f) => f.endsWith('.tscl') && p.importsOf(f).some((i) => i.nameStart < 0 && i.target === prop.file))])) {
      const fileText = textOf(p, file)
      if (!fileText) continue
      for (const imp of p.importsOf(file).filter((i) => i.target === prop.file)) {
        add(file, fileText, attributesNamed(fileText, file, imp.name, prop.name), prop.name.length)
      }
    }
  }
  return { changes }
}

/** The identifier around `offset`, if any. */
function wordAt(text: string, offset: number): { text: string; start: number } | undefined {
  let a = offset, b = offset
  while (a > 0 && /[\w$]/.test(text[a - 1]!)) a--
  while (b < text.length && /[\w$]/.test(text[b]!)) b++
  return a < b && IDENT.test(text.slice(a, b)) ? { text: text.slice(a, b), start: a } : undefined
}

/** A declaration's name: after the quote of a quoted key (defProps<{ 'name': string }>()). */
const nameAt = (text: string, at: number) => (text[at] === '"' || text[at] === "'" ? at + 1 : at)

/** The key of the prop's default in defProps<T>(() => ({ name: 'Ada' })), if its default is one. */
function defaultKeyAt(text: string, input: Input): number | undefined {
  if (input.defaultStart === undefined) return undefined
  const m = /(["']?)([\w$]+)\1\s*:\s*$/.exec(text.slice(Math.max(0, input.defaultStart - 200), input.defaultStart))
  return m?.[2] === input.name ? input.defaultStart - m[0].length + m[1]!.length : undefined
}

/**
 * Code with what isn't code blanked (same offsets): comments, regular expressions and template literals' text (their
 * `${…}` kept), and with `strings`, string literals too.
 */
function masked(code: string, strings: boolean): string {
  const blank = (a: number, b: number) => code.slice(a, b).replace(/[^\n]/g, ' ')
  let out = '', i = 0, depth = 0, prev = ''
  const holes: number[] = [] // the brace depth each open ${ started at
  while (i < code.length) {
    const c = code[i]!
    let j = -1
    if (code.startsWith('{{--', i)) j = (code.indexOf('--}}', i + 4) + 1 || code.length - 3) + 3
    else if (c === '/' && code[i + 1] === '/') j = code.indexOf('\n', i) === -1 ? code.length : code.indexOf('\n', i)
    else if (c === '/' && code[i + 1] === '*') j = (code.indexOf('*/', i + 2) + 1 || code.length - 1) + 1
    else if (c === '/' && /^$|[(,=:[!&|?{};+\-*%<>~^]$/.test(prev)) {
      // a regular expression literal (where an expression starts), its class and escapes skipped, then its flags
      let k = i + 1, cls = false
      while (k < code.length && code[k] !== '\n' && (cls || code[k] !== '/')) { if (code[k] === '\\') k++; else if (code[k] === '[') cls = true; else if (code[k] === ']') cls = false; k++ }
      j = k + 1
      while (j < code.length && /[a-z]/.test(code[j]!)) j++
    } else if ((c === '"' || c === "'") && strings) {
      let k = i + 1
      while (k < code.length && code[k] !== c && code[k] !== '\n') k += code[k] === '\\' ? 2 : 1
      j = k + 1
    } else if (c === '`' || (c === '}' && holes.at(-1) === depth)) {
      if (c === '}') holes.pop()
      let k = i + 1
      while (k < code.length && code[k] !== '`' && !(code[k] === '$' && code[k + 1] === '{')) k += code[k] === '\\' ? 2 : 1
      if (code[k] === '$') { holes.push(depth); j = k + 2 } else j = k + 1
    }
    if (j !== -1) { j = Math.min(j, code.length); out += blank(i, j); i = j; prev = 'a'; continue }
    // x++ / y: ++ and -- after an operand end it (a / after them divides)
    if ((c === '+' || c === '-') && code[i + 1] === c && prev === 'a') { out += c + c; i += 2; continue }
    if (c === '{') depth++
    else if (c === '}') depth--
    out += c
    if (!/\s/.test(c)) prev = /[\w$)\]]/.test(c) ? 'a' : c
    i++
  }
  return out
}

/** The component's code ranges (script, holes, block heads, binding values), each as [start, end]. */
const codeRanges = (text: string) => scan(text).blank

/**
 * Where the component reads the prop: `props.name` and `props['name']` (defProps<T>()'s variable), and `name` itself
 * where it is a local (an @input, or bound by a pattern), in its code: the script, the template's holes, block heads
 * and binding values. Not in strings, comments, regular expressions or a template literal's text.
 */
function reads(parsed: Parsed, text: string, name: string): Read[] {
  const input = parsed.inputs.find((i) => i.name === name)!
  const local = !parsed.props?.keys.includes(name) || input.bindingStart !== undefined
  const via = parsed.props?.name
  const re = (s: string) => s.replace(/\$/g, '\\$')
  const out: Read[] = []
  for (const [a, b] of codeRanges(text)) {
    const code = masked(text.slice(a, b), true)
    for (const m of code.matchAll(new RegExp(`(?<![\\w$])(?:(${via ? re(via) : '(?!)'})\\s*\\??\\.\\s*)?${re(name)}(?![\\w$])`, 'g'))) {
      const at = a + m.index! + m[0].length - name.length
      const before = code.slice(0, m.index!)
      const after = code.slice(m.index! + m[0].length)
      if (m[1]) out.push({ at })
      // a local read: not a member (x.name), not an object's key ({ name: 1 }; a ternary's `? name :` is a read);
      // a shorthand property ({ name }) keeps its key
      else if (local && !/\.\s*$/.test(before) && !(/[{,]\s*$/.test(before) && /^\s*:/.test(after))) out.push(shorthand(code, m.index!, after) ? { at, key: true } : { at })
    }
    if (!via) continue
    // props['name']: the key, inside its quotes
    const keep = masked(text.slice(a, b), false)
    for (const m of keep.matchAll(new RegExp(`(?<![\\w$])${re(via)}\\s*(?:\\?\\.)?\\s*\\[\\s*(["'])${re(name)}\\1\\s*\\]`, 'g'))) {
      if (code[m.index!] !== ' ') out.push({ at: a + m.index! + m[0].indexOf(m[1]!) + 1 })
    }
  }
  const own = [input.nameStart, nameAt(text, input.nameStart), input.bindingStart]
  return out.filter((r) => !own.includes(r.at))
}

/** Whether the name at `i` in `code` is a shorthand property: between `{` or `,` and `,` or `}`, inside an object's braces. */
function shorthand(code: string, i: number, after: string): boolean {
  if (!/[{,]\s*$/.test(code.slice(0, i)) || !/^\s*[,}]/.test(after)) return false
  // the bracket it's in: an argument list or an array isn't an object; a hole's {{ }} isn't either
  for (let k = i - 1, depth = 0; k >= 0; k--) {
    const c = code[k]!
    if (c === ')' || c === ']' || c === '}') depth++
    else if (c === '(' || c === '[' || c === '{') {
      if (depth) { depth--; continue }
      return c === '{' && code[k - 1] !== '{' && code[k + 1] !== '{'
    }
  }
  return false
}

/** The names a parameter list binds: each parameter without its default and type (`value = props.name`, `n: T`). */
function bound(params: string): string {
  const out: string[] = []
  let depth = 0, from = 0, cut = -1
  for (let k = 0; k <= params.length; k++) {
    const c = params[k]
    if (c === '=' && params[k + 1] === '>') { k++; continue }
    if (c === '(' || c === '[' || c === '{' || c === '<') depth++
    else if (c === ')' || c === ']' || c === '}' || c === '>') depth--
    else if (!depth && (c === '=' || c === ':') && cut === -1) cut = k
    else if (c === undefined || (!depth && c === ',')) { out.push(params.slice(from, cut === -1 ? k : cut)); from = k + 1; cut = -1 }
  }
  return out.join(',')
}

/** Whether the component declares the prop's name again (or its defProps variable's, for props.name reads). */
function shadowed(parsed: Parsed, text: string, input: Input): boolean {
  const local = !parsed.props?.keys.includes(input.name) || input.bindingStart !== undefined
  const names = [...(local ? [input.name] : []), ...(parsed.props ? [parsed.props.name] : [])]
  const own = new Set([input.nameStart, nameAt(text, input.nameStart), input.bindingStart, parsed.props?.nameStart])
  for (const [a, b] of codeRanges(text)) {
    const code = masked(text.slice(a, b), true)
    for (const n of names) {
      const w = `(?<![\\w$.])${n.replace(/\$/g, '\\$')}(?![\\w$])`
      // let/const/var/function/class n, a pattern's n, a parameter (function f(n), (n) =>, n =>), catch (n), @for (n of …)
      const decl = new RegExp(`\\b(?:let|const|var|function|class)\\s+(${w})|\\b(?:let|const|var)\\s*[{[][^=;]*?(${w})|(${w})\\s*=>|\\bcatch\\s*\\(\\s*(${w})|@for\\s*\\(\\s*(${w})`, 'g')
      for (const m of code.matchAll(decl)) {
        const g = m.slice(1).findIndex(Boolean) + 1
        if (!own.has(a + m.index! + m[0].lastIndexOf(m[g]!))) return true
      }
      for (const m of code.matchAll(/\bfunction\b[^(]*\(([^)]*)\)|\(([^()]*)\)\s*=>/g)) if (new RegExp(w).test(bound(m[1] ?? m[2]!))) return true
    }
  }
  return false
}

/** Where `<tag …>` openings of the import named `importName` in `text` set `prop`: `prop="…"`, `[prop]`, `[(prop)]`. */
function attributesNamed(text: string, path: string, importName: string, prop: string): number[] {
  const out: number[] = []
  for (const t of tagsIn(text, path.endsWith('.md'))) {
    if (text[t.start - 1] !== '<' || !namesImport(t.name, importName)) continue
    const end = tagEnd(text, t.end)
    const inside = text.slice(t.end, end)
    // each attribute's name, values (quoted or not) skipped
    for (const m of inside.matchAll(/\s([^\s"'=<>/]+)(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/g)) {
      const n = /^(\[\(|\[)?([^\s\]()]+)(\)\]|\])?$/.exec(m[1]!)
      if (n?.[2] === prop) out.push(t.end + m.index! + 1 + (n[1]?.length ?? 0))
    }
  }
  return out
}
