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

/** The prop the cursor names, and where its name is in `text`: undefined when it names none. */
export function propAt(project: Project, path: string, text: string, offset: number): Prop | undefined {
  const parsed = project.componentAt(path)
  const word = wordAt(text, offset)
  // On a component's attribute: the component's prop
  const ctx = contextAt(text, offset)
  if (ctx.kind === 'attr-name') {
    const m = /^(\[\(|\[)?([A-Za-z_$][\w$]*)(\)\]|\])?/.exec(text.slice(ctx.start))
    const imp = m && project.importsOf(path).find((i) => namesImport(ctx.tag, i.name))
    const at = m ? ctx.start + (m[1]?.length ?? 0) : -1
    if (!imp?.target || offset < at || offset > at + m![2]!.length) return undefined
    return project.componentAt(imp.target)?.inputs.some((i) => i.name === m![2]) ? { file: imp.target, name: m![2]!, at } : undefined
  }
  if (!parsed || !word) return undefined
  const input = parsed.inputs.find((i) => i.name === word.text)
  if (!input || !IDENT.test(input.name)) return undefined
  // Its declaration, or where a pattern binds it (const { title } = defProps<T>())
  if (word.start === input.nameStart || word.start === input.bindingStart) return { file: path, name: input.name, at: word.start }
  // A read: props.title, or the local where it has one
  if (!reads(parsed, text, input.name).includes(word.start)) return undefined
  return { file: path, name: input.name, at: word.start }
}

/** The edits renaming `prop` to `newName`: in its component and wherever it's used, in each of `projects`. */
export function propRenameEdits(projects: Project[], prop: Prop, newName: string, open: { path: string; text: string }): WorkspaceEdit | undefined {
  if (!IDENT.test(newName)) return undefined
  const textOf = (p: Project, file: string) => (file === open.path ? open.text : p.textOf(file))
  const changes: Record<string, TextEdit[]> = {}
  const add = (file: string, text: string, starts: number[], length: number) => {
    const uri = URI.file(file).toString()
    const seen = new Set((changes[uri] ?? []).map((e) => `${e.range.start.line}:${e.range.start.character}`))
    for (const s of starts) {
      const range: Range = { start: positionAt(text, s), end: positionAt(text, s + length) }
      if (seen.has(`${range.start.line}:${range.start.character}`)) continue
      seen.add(`${range.start.line}:${range.start.character}`)
      ;(changes[uri] ??= []).push({ range, newText: newName })
    }
  }
  const owner = projects.find((p) => p.componentAt(prop.file)) ?? projects[0]!
  const parsed = owner.componentAt(prop.file)
  const text = textOf(owner, prop.file)
  const input = parsed?.inputs.find((i) => i.name === prop.name)
  if (!parsed || !text || !input) return undefined
  add(prop.file, text, [input.nameStart, ...(input.bindingStart === undefined ? [] : [input.bindingStart]), ...reads(parsed, text, prop.name)], prop.name.length)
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

/**
 * Where the component reads the prop: `props.name` (defProps<T>()'s variable), and `name` itself where it is a local
 * (an @input, or bound by a pattern), in its code: the script, the template's holes, block heads and binding values.
 * ponytail: by text, outside strings and comments: a local that shadows the name (an @for item) is renamed too, and
 * a read inside a template string's ${…} isn't.
 */
function reads(parsed: NonNullable<ReturnType<Project['componentAt']>>, text: string, name: string): number[] {
  const input = parsed.inputs.find((i) => i.name === name)!
  const local = !parsed.props?.keys.includes(name) || input.bindingStart !== undefined
  const via = parsed.props?.name
  const out: number[] = []
  for (const [a, b] of scan(text).blank) {
    const code = text.slice(a, b).replace(/(["'])(?:\\.|(?!\1)[^\\\n])*\1|\/\/[^\n]*|\/\*[\s\S]*?\*\/|\{\{--[\s\S]*?--\}\}/g, (m) => ' '.repeat(m.length))
    for (const m of code.matchAll(new RegExp(`(?<![\\w$])(?:(${via ? via.replace(/\$/g, '\\$') : '(?!)'})\\s*\\??\\.\\s*)?${name.replace(/\$/g, '\\$')}(?![\\w$])`, 'g'))) {
      const at = a + m.index! + m[0].length - name.length
      const before = code.slice(0, m.index!)
      if (m[1]) out.push(at)
      // a local read: not a member (x.name), not an object's key ({ name: 1 }; a ternary's `? name :` is a read)
      else if (local && !/\.\s*$/.test(before) && !(/[{,]\s*$/.test(before) && /^\s*:/.test(code.slice(m.index! + m[0].length)))) out.push(at)
    }
  }
  return out.filter((at) => at !== input.nameStart && at !== input.bindingStart)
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
