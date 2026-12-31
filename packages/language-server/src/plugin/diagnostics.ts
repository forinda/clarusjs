// Template errors: the compiler's, for the open file, at their place. A syntax error is left to the TypeScript 7.1
// content mapper when the editor runs it (it reports them too, also for `tsc`), so one mistake isn't two errors.
import type { CodeAction, Diagnostic, Range } from '@volar/language-service'
import { URI } from 'vscode-uri'
import { resolveIcon } from 'clarusjs/icons'
import { existsSync, readFileSync } from 'node:fs'
import { appRootOf, folderLayouts } from '../../../clarusjs/src/vite/folder-layouts.ts' // the build's own rule, bundled
import { layoutSlotsOf, parentLayoutsFor, type Files } from '../../../clarusjs/src/vite/graph.ts' // likewise
import { fromLineColumn, positionAt } from '../positions.ts'
import type { Project } from '../project.ts'

export function diagnosticsFor(project: Project, path: string, text: string): Diagnostic[] {
  const { compile, parse, ClarusError } = project.compiler
  try {
    // Warnings: things that compile but likely aren't meant. (A project's older clarusjs has none.)
    // Components used by name (#458, and libraries'): without their names, <ui-field [(value)]> is checked as an HTML
    // element, an error the build and `clarusjs check` don't give.
    // A page's folder layouts (+layout.tscl in its folder and above, #847) wrap it, so its top-level @slot fills are
    // theirs, as the build and `clarusjs check` see it. The app is the folder above src/pages: a monorepo's package too.
    // ponytail: not the Vite config's `layouts` (the editor doesn't read the config; `clarusjs check` does). Upgrade
    // path: the trusted project's config layouts, loaded as check loads them.
    // ponytail: a +layout.tscl created or deleted while a page is open shows on the page's next edit: Volar keeps a
    // page's pull diagnostics until its text changes (interFileDependencies would switch the extension to push mode).
    // So does a saved edit of a module an <icon [map]> imports its map from (#2135): the component shows it on its next edit.
    const app = appRootOf(path)
    const layouts = app === undefined ? undefined : folderLayouts(app, path)
    // A folder layout's own top-level fills go to the layouts around it (#850 P2, #1746), typed by their slots, as in
    // the build.
    // ponytail: layouts set in the Vite config aren't known here, so with any (a `layouts` key in vite.config.*) the
    // fills aren't checked, as before #1746. Upgrade path: the trusted project's config layouts, as check loads them.
    const configured = app !== undefined && ['ts', 'mts', 'js', 'mjs'].some((x) => { const f = `${app}/vite.config.${x}`; return existsSync(f) && /\blayouts\s*:/.test(readFileSync(f, 'utf8')) })
    const parentLayouts = app === undefined || layouts || configured ? undefined : parentLayoutsFor(app, path, [])
    // The layouts' open text, saved or not (#1774 review); from disk when not open
    const layoutSlots = parentLayouts && layoutSlotsOf(app!, parentLayouts, { read: (file: string) => project.textOf(file) ?? readFileSync(file, 'utf8'), names: () => project.componentNames() } as Pick<Files, 'read' | 'names'> as Files)
    const warnings = (compile(text, { file: path, target: 'client', icon: (name) => resolveIcon(name, path), iconModule: (spec) => project.iconModule(spec, path), components: project.componentNames(), ...(layouts ? { layouts } : {}), ...(parentLayouts ? { parentLayouts } : {}), ...(layoutSlots ? { layoutSlots } : {}) }).warnings ?? []).map((w) => diagnostic(w, 2))
    // Lint (#304), once the template compiles: the built-in rules at their default levels.
    // ponytail: the editor doesn't read the Vite config (its `lint` levels, `lintRules`); `clarusjs check` does.
    // Upgrade path: the trusted project's levels and rules, loaded as check loads them.
    const linted = lintOf(project, path, text).map((m) => lintDiagnostic(m))
    // A warning lint also reports once, as lint's: that one has the rule's name and its quick fix.
    return [...warnings.filter((w) => !linted.some((l) => sameAt(w, l))), ...linted]
  } catch (err) {
    if (!(err instanceof ClarusError)) return []
    // An icon error stops the compile at the first; checkIcons finds the rest, as clarusjs check reports them.
    const icons = iconErrors(project, path, text)
    if (icons.some((e) => e.line === err.line && e.column === err.column && e.message === err.message)) return icons.map((e) => diagnostic(e, 1))
    if (project.mapperServing && project.mapperConfigured(path)) {
      try { parse(text, path) } catch { return [] } // a syntax error: the mapper's
    }
    // An error lint also reports (one-root, an error since 0.38) is lint's, with the rule's name and its quick fix,
    // shown with lint's other findings (the template parses).
    const error = diagnostic(err, 1)
    let linted: Diagnostic[] = []
    try { linted = lintOf(project, path, text).map((m) => lintDiagnostic(m)) } catch {}
    return linted.some((l) => sameAt(error, l)) ? linted : [error]
  }
}

type Findings = ReturnType<NonNullable<Project['compiler']['lint']>>
/**
 * The file's lint findings, from the last run while its text and the project's lint are the same (#877): code actions
 * ask on every cursor move, and diagnostics again for the same text. One entry per file, on the project.
 */
function lintOf(project: Project, path: string, text: string): Findings {
  const lint = project.compiler.lint
  if (!lint) return []
  const last = project.linted.get(path)
  if (last && last.text === text && last.lint === lint) return last.found as Findings
  const found = lint(text, path)
  project.linted.set(path, { text, lint, found })
  return found
}

/** The same message at the same place. */
const sameAt = (a: Diagnostic, b: Diagnostic): boolean => a.message === b.message && a.range.start.line === b.range.start.line && a.range.start.character === b.range.start.character

/** The lint findings on the lines of `range` that have a fix, as quick fixes. */
export function quickFixes(project: Project, path: string, text: string, range: Range): CodeAction[] {
  let found
  try { found = lintOf(project, path, text) } catch (err) { return errorFix(project, path, text, range, err) }
  const linted: CodeAction[] = found.flatMap((m) => {
    const fix = (m as { fix?: { start: number; end: number; text: string } }).fix
    if (!fix || m.line - 1 < range.start.line || m.line - 1 > range.end.line) return []
    const edit = { range: { start: positionAt(text, fix.start), end: positionAt(text, fix.end) }, newText: fix.text }
    return [{ title: `Fix ${m.rule} (clarusjs)`, kind: 'quickfix', diagnostics: [lintDiagnostic(m)], edit: { changes: { [URI.file(path).toString()]: [edit] } } }]
  })
  // A template that parses can still fail to compile with a certain fix (a factory's old name, its lint rule ignored or
  // off, #2076 P4 review); offered unless lint's fix makes the same edit.
  let failed: unknown
  try { project.compiler.compile(text, { file: path, target: 'client', components: project.componentNames() }) } catch (err) { failed = err }
  const same = (a: CodeAction, b: CodeAction) => JSON.stringify(Object.values(a.edit?.changes ?? {})[0]?.[0]) === JSON.stringify(Object.values(b.edit?.changes ?? {})[0]?.[0])
  const compiled = failed === undefined ? [] : errorFix(project, path, text, range, failed).filter((e) => !linted.some((l) => same(l, e)))
  return [...linted, ...compiled]
}

/**
 * A template error's certain fix (#2076 P4: a repeated import), as a quick fix: lint can't run on a file that doesn't
 * parse, so this is the one it has. A project's older clarusjs gives errors without fixes.
 */
function errorFix(project: Project, path: string, text: string, range: Range, err: unknown): CodeAction[] {
  if (!(err instanceof project.compiler.ClarusError)) return []
  const e = err as InstanceType<typeof project.compiler.ClarusError> & { fix?: { start: number; end: number; text: string }[] }
  if (!e.fix?.length || e.line - 1 < range.start.line || e.line - 1 > range.end.line) return []
  const edits = e.fix.map((f) => ({ range: { start: positionAt(text, f.start), end: positionAt(text, f.end) }, newText: f.text }))
  return [{ title: `Fix ${e.code ?? 'it'} (clarusjs)`, kind: 'quickfix', diagnostics: [diagnostic(e, 1)], edit: { changes: { [URI.file(path).toString()]: edits } } }]
}

/**
 * A lint finding: message and place are already separate. Its code is the rule's name, as lint levels use it; a built-in
 * rule's links to the page of its CL code (#2076).
 */
function lintDiagnostic(m: { rule: string; code?: string; message: string; line: number; column: number; severity: 'warning' | 'error' }): Diagnostic {
  const start = fromLineColumn(m.line, m.column)
  return {
    range: { start, end: { line: start.line, character: start.character + 1 } }, message: m.message, severity: m.severity === 'error' ? 1 : 2, source: 'clarusjs', code: m.rule,
    ...(m.code ? { codeDescription: { href: `https://clarusjs.com/errors/${m.code}` } } : {}),
  }
}

/**
 * A located compiler error or warning (1 error, 2 warning) as a diagnostic: its message without the location, and its
 * code linked to the page that explains it (#2076). A project's older clarusjs gives errors without codes.
 */
function diagnostic(err: { message: string; file: string; line: number; column: number; code?: string; related?: { file: string; line: number; column: number; label: string }[] }, severity: 1 | 2): Diagnostic {
  const start = fromLineColumn(err.line, err.column)
  // Its other places (#2076 P4), such as where a name was first declared
  const related = err.related?.map((r) => {
    const at = fromLineColumn(r.line, r.column)
    return { location: { uri: URI.file(r.file).toString(), range: { start: at, end: { line: at.line, character: at.character + 1 } } }, message: r.label }
  })
  return {
    range: { start, end: { line: start.line, character: start.character + 1 } },
    message: err.message.slice(`${err.file}:${err.line}:${err.column} `.length),
    severity,
    source: 'clarusjs',
    ...(err.code ? { code: err.code, codeDescription: { href: `https://clarusjs.com/errors/${err.code}` } } : {}),
    ...(related?.length ? { relatedInformation: related } : {}),
  }
}

/** Every <icon> error in the file, with a clarusjs that has built-in icons (none on a syntax error). */
function iconErrors(project: Project, path: string, text: string): { message: string; file: string; line: number; column: number }[] {
  const { parse, checkIcons } = project.compiler
  if (!checkIcons) return []
  try {
    return checkIcons(parse(text, path), path, text, (name) => resolveIcon(name, path), (spec) => project.iconModule(spec, path))
  } catch {
    return []
  }
}
