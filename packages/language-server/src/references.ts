// References and renames. A component's references are its tags in every file importing the same file (whatever name
// each gives it) and those import names. Renaming a tag or import name renames it in that file only (an import name
// is the file's own). Renaming or moving a .tscl file rewrites every @import that resolves to it, Markdown pages
// included, and the moved file's own relative imports.
import { sep } from 'node:path'
import { dirname, relative, resolve } from 'node:path'
import type { Location, Range, WorkspaceEdit } from '@volar/language-service'
import { URI } from 'vscode-uri'
import { tagsIn } from './blank.ts'
import { positionAt } from './positions.ts'
import type { Import, Project } from './project.ts'
import { kebabOf, namesImport } from './tag-names.ts'

const rangeOf = (text: string, start: number, end: number): Range => ({ start: positionAt(text, start), end: positionAt(text, end) })

/** The real `<name` / `</name` tag names in a file's text that name this import (kebab case too): offset and length. */
const tagsNamed = (text: string, name: string, path: string) => tagsIn(text, path.endsWith('.md')).filter((t) => namesImport(t.name, name)).map((t) => ({ at: t.start, length: t.name.length }))

/** The import a cursor names: on its import name, or on one of its tags. */
function importAt(project: Project, path: string, text: string, offset: number): Import | undefined {
  const imports = project.importsOf(path)
  const onName = imports.find((i) => i.nameStart >= 0 && offset >= i.nameStart && offset <= i.nameStart + i.name.length)
  if (onName) return onName
  const tag = tagsIn(text, path.endsWith('.md')).find((t) => offset >= t.start && offset <= t.end)
  return tag && imports.find((i) => namesImport(tag.name, i.name))
}

/**
 * The component's references: resolved in the file's own project, then looked up in `projects` (#879·2 review: every
 * app in a monorepo is a project of its own, and two may import one shared component), each file once.
 */
export function references(project: Project, path: string, text: string, offset: number, projects: Project[] = [project]): Location[] {
  const imp = importAt(project, path, text, offset)
  if (!imp?.target) return []
  const out: Location[] = []
  const seen = new Set<string>()
  for (const p of projects.includes(project) ? projects : [project, ...projects]) {
    // A component used by name (#458) has no @import line: any .tscl file may use it.
    // ponytail: reads every file's imports, so a by-name component's references cost O(files); index them if it's slow.
    const byName = p.files().some((f) => f.endsWith('.tscl') && p.importsOf(f).some((i) => i.nameStart < 0 && i.target === imp.target))
    const files = byName ? new Set([...p.importersOf(imp.target), ...p.files().filter((f) => f.endsWith('.tscl'))]) : p.importersOf(imp.target)
    for (const file of files) {
      if (seen.has(file)) continue
      seen.add(file)
      const fileText = file === path ? text : p.textOf(file) ?? ''
      const uri = URI.file(file).toString()
      for (const i of p.importsOf(file).filter((x) => x.target === imp.target)) {
        if (i.nameStart >= 0) out.push({ uri, range: rangeOf(fileText, i.nameStart, i.nameStart + i.name.length) })
        for (const t of tagsNamed(fileText, i.name, file)) out.push({ uri, range: rangeOf(fileText, t.at, t.at + t.length) })
      }
    }
  }
  return out
}

/** The range renaming would change (the name under the cursor), for prepareRename. */
export function renameRange(project: Project, path: string, text: string, offset: number): Range | undefined {
  const imp = importAt(project, path, text, offset)
  if (!imp || imp.nameStart < 0) return undefined // used by name: its name is its file's
  const at = [{ at: imp.nameStart, length: imp.name.length }, ...tagsNamed(text, imp.name, path)].find((s) => offset >= s.at && offset <= s.at + s.length)
  return at === undefined ? undefined : rangeOf(text, at.at, at.at + at.length)
}

export function renameEdits(project: Project, path: string, text: string, offset: number, newName: string): WorkspaceEdit | undefined {
  const imp = importAt(project, path, text, offset)
  if (!imp || imp.nameStart < 0) return undefined // used by name: renaming its tags here would leave them unresolved
  // A tag written in kebab case keeps that form (<my-card> → <my-tile> when MyCard becomes MyTile).
  const named = [{ at: imp.nameStart, length: imp.name.length }, ...tagsNamed(text, imp.name, path)]
  const edits = named.map((t) => ({ range: rangeOf(text, t.at, t.at + t.length), newText: t.length !== imp.name.length || text.slice(t.at, t.at + t.length) !== imp.name ? kebabOf(newName) : newName }))
  return { changes: { [URI.file(path).toString()]: edits } }
}

/** A specifier for `target` from `importer`, in the style of `previous` (~/ stays ~/; otherwise relative). */
function specifierFor(project: Project, importer: string, target: string, previous: string): string {
  const fromSrc = relative(resolve(project.root, 'src'), target).split('\\').join('/')
  if (previous.startsWith('~/') && !fromSrc.startsWith('..')) return `~/${fromSrc}` // still under src/
  if (previous.startsWith('/')) return `/${relative(project.root, target).split('\\').join('/')}`
  const rel = relative(dirname(importer), target).split('\\').join('/')
  return rel.startsWith('.') ? rel : `./${rel}`
}

/**
 * Edits for files being renamed or moved, all at once (a multi-select drag moves several): every @import whose file
 * or target moves is rewritten from their final places, so two moved files that import each other stay linked and no
 * two edits touch one specifier. Every workspace project's importers are included.
 */
/**
 * The moves an editor reports, as file moves: a folder as each file under it that is indexed or imported (a .json an
 * indexed file imports moves with it too: #2062 review), else a .tscl file or a Markdown page as is (#2062); other
 * files dropped. A folder is known by what is under it, whatever its name (a folder components.md).
 */
export function movedFiles(projects: Project[], renames: [string, string][]): [string, string][] {
  const out: [string, string][] = []
  const known = new Set(projects.flatMap((p) => p.files().flatMap((f) => [f, ...p.importsOf(f).flatMap((i) => (i.target ? [i.target] : []))])))
  for (const [from, to] of renames) {
    const under = [...known].filter((f) => f.startsWith(from + sep))
    if (under.length) for (const f of under) out.push([f, to + f.slice(from.length)])
    else if (from.endsWith('.tscl') || from.endsWith('.md')) out.push([from, to])
  }
  return out
}

export function fileRenameEdits(projects: Project[], renames: [string, string][]): WorkspaceEdit {
  const moved = new Map(renames)
  const changes: NonNullable<WorkspaceEdit['changes']> = {}
  const seen = new Set<string>() // a file indexed by two projects (nested folders) is edited once
  for (const project of projects) {
    const files = new Set<string>([...moved.keys()].flatMap((old) => [old, ...project.importersOf(old)]))
    for (const file of files) {
      const text = project.textOf(file) ?? ''
      const from = moved.get(file) ?? file
      for (const i of project.importsOf(file)) {
        if (!i.target || i.start < 0 || (!moved.has(file) && !moved.has(i.target))) continue
        const to = moved.get(i.target) ?? i.target
        // A package or tsconfig-paths specifier that still reaches the target stays.
        const ours = i.specifier.startsWith('.') || i.specifier.startsWith('~/') || i.specifier.startsWith('/')
        if (!ours && project.resolve(i.specifier, from) === to) continue
        const next = ours || moved.has(i.target) ? specifierFor(project, from, to, i.specifier) : i.specifier
        const key = `${file}:${i.start}`
        if (next === i.specifier || seen.has(key)) continue
        seen.add(key)
        ;(changes[URI.file(file).toString()] ??= []).push({ range: rangeOf(text, i.start, i.end), newText: next })
      }
    }
  }
  return { changes }
}
