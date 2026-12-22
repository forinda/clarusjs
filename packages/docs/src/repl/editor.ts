// The playground's editor (#1386): CodeMirror 6 over the page's textarea, which it hides and keeps in step (the
// textarea is the editor before this loads, and what's typed there is kept). HTML highlighting with clarusjs's own
// syntax marked on top ({{ }}, @if / @for blocks), compile errors as diagnostics on their line, and Tab that indents
// (Esc, then Tab, leaves the editor, as CodeMirror does with indentWithTab).
import { indentWithTab, isolateHistory } from '@codemirror/commands'
import { css } from '@codemirror/lang-css'
import { html } from '@codemirror/lang-html'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import type { CompletionContext, CompletionResult } from '@codemirror/autocomplete'
import { type Diagnostic, lintGutter, setDiagnostics } from '@codemirror/lint'
import { Compartment, EditorState, type Extension, Prec, RangeSet, StateEffect, StateField } from '@codemirror/state'
import { Decoration, type DecorationSet, EditorView, gutter, GutterMarker, hoverTooltip, type KeyBinding, keymap, MatchDecorator, ViewPlugin, type ViewUpdate } from '@codemirror/view'
import { tags as t } from '@lezer/highlight'
import { basicSetup } from 'codemirror'
import type { TypeCompletion, TypeDiagnostic, TypeHover } from './types.ts'
import type { Where } from './where.ts'
import type { Note } from './compile.worker.ts'

// The colours come from the chosen theme (editor-themes.ts), as --ed-* custom properties on the editor's box.
const colours = HighlightStyle.define([
  { tag: [t.tagName, t.angleBracket], color: 'var(--ed-tag)' },
  { tag: t.attributeName, color: 'var(--ed-attr)' },
  { tag: [t.string, t.attributeValue], color: 'var(--ed-string)' },
  { tag: t.comment, color: 'var(--ed-comment)', fontStyle: 'italic' },
  { tag: [t.keyword, t.controlKeyword, t.definitionKeyword, t.modifier], color: 'var(--ed-keyword)' },
  { tag: [t.function(t.variableName), t.function(t.propertyName)], color: 'var(--ed-bind)' },
  { tag: [t.number, t.bool, t.null], color: 'var(--ed-literal)' },
  // styles.css: properties, class and pseudo selectors, units and colours
  { tag: t.propertyName, color: 'var(--ed-attr)' },
  { tag: [t.className, t.labelName, t.constant(t.className)], color: 'var(--ed-tag)' },
  { tag: [t.unit, t.atom, t.color], color: 'var(--ed-literal)' },
])

// clarusjs's syntax over the HTML: block keywords (@if, @for, @else…) and {{ interpolations }}.
const tscl = (pattern: RegExp, cls: string) => {
  const marks = new MatchDecorator({ regexp: pattern, decoration: Decoration.mark({ class: cls }) })
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet
      constructor(view: EditorView) {
        this.decorations = marks.createDeco(view)
      }
      update(update: ViewUpdate) {
        this.decorations = marks.updateDeco(update, this.decorations)
      }
    },
    { decorations: (v) => v.decorations },
  )
}

const theme = EditorView.theme({
  '&': { height: '100%', background: 'var(--ed-bg)', color: 'var(--ed-fg)', fontSize: 'var(--ed-size-shown, var(--ed-size))' },
  '&.cm-focused': { outline: '2px solid var(--ed-accent)', outlineOffset: '-2px' },
  '.cm-scroller': { fontFamily: 'var(--ed-font)', lineHeight: '1.6' },
  '.cm-content': { caretColor: 'var(--ed-fg)', padding: '12px 0' },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--ed-fg)', borderLeftWidth: '2px' },
  '.cm-gutters': { background: 'var(--ed-bg)', color: 'var(--ed-gutter)', border: '0', borderRight: '1px solid color-mix(in srgb, var(--ed-gutter) 30%, transparent)' },
  '.cm-activeLine, .cm-activeLineGutter': { background: 'color-mix(in srgb, var(--ed-accent) 8%, transparent)' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': {
    background: 'color-mix(in srgb, var(--ed-accent) 28%, transparent) !important',
  },
  '.cm-matchingBracket': { background: 'color-mix(in srgb, var(--ed-accent) 25%, transparent)', outline: '0' },
  '.cm-tscl-block': { color: 'var(--ed-keyword)', fontWeight: '600' },
  '.cm-tscl-hole': { color: 'var(--ed-bind)' },
  '.cm-tooltip': { background: 'var(--ed-bg)', border: '1px solid var(--ed-gutter)', color: 'var(--ed-fg)' },
  '.cm-where-gutter .cm-gutterElement': { padding: '0 2px 0 0' },
  '.cm-where': { display: 'block', width: '3px', height: '100%', borderRadius: '2px' },
  '.cm-where-server': { background: 'color-mix(in srgb, var(--ed-gutter) 45%, transparent)' },
  '.cm-where-both': { background: 'var(--ed-keyword)' },
  '.cm-where-live': { background: 'var(--ed-accent)' },
  '.cm-type-hover': { padding: '6px 10px', maxWidth: 'min(560px, 90vw)', fontFamily: 'var(--ed-font)', fontSize: '13px' },
  '.cm-type-hover code': { display: 'block', whiteSpace: 'pre-wrap', color: 'var(--ed-fg)' },
  '.cm-type-hover p': { margin: '6px 0 0', fontFamily: 'var(--font-sans, system-ui)', color: 'var(--ed-comment)', whiteSpace: 'pre-wrap' },
})

export type Editor = {
  view: EditorView
  get(): string
  /** Replace the whole source, as one undoable change. */
  set(source: string): void
  /** Replace the whole source as an edit (one undo step, reported to `changed`), keeping the cursor's line. */
  edit(source: string): void
  /** Wrap long lines, or scroll them sideways. */
  wrap(on: boolean): void
  /** Tint each line by where it runs (#1388). */
  where(lines: Record<number, Where>): void
  /** Mark TypeScript's errors (#1387), with the compile error's marks. */
  typeErrors(list: TypeDiagnostic[]): void
  /** Mark a compile error ("line:col message") on its line, or clear the marks. */
  error(message: string | null): void
  /** Mark the compiler's warnings and the lint rules' findings, as `clarusjs check` reports them. */
  notes(list: Note[]): void
}

/** Put the editor in place of `area`, starting from its text; `changed` runs after each edit made by typing. */
/** Where hover and completions come from (#1387): the types worker. */
export type Types = {
  hover(source: string, offset: number): Promise<TypeHover | null>
  completions(source: string, offset: number): Promise<TypeCompletion[] | null>
}

// Hover: the type, as code, then its doc.
const hoverFrom = (types: Types) =>
  hoverTooltip(async (view, pos) => {
    const found = await types.hover(view.state.doc.toString(), pos)
    if (!found) return null
    return {
      pos: found.from,
      end: found.to,
      above: true,
      create() {
        const dom = document.createElement('div')
        dom.className = 'cm-type-hover'
        const [signature, ...docs] = found.text.split('\n\n')
        const code = dom.appendChild(document.createElement('code'))
        code.textContent = signature
        if (docs.length) dom.appendChild(document.createElement('p')).textContent = docs.join('\n\n')
        return { dom }
      },
    }
  })

// Completions: the script's names and members, in the script and in the template's expressions. Asked for while a
// word is typed, after a dot, or with Ctrl+Space.
// (One source, made once: CodeMirror knows a source's answers by the function's identity.)
function completionsFrom(types: Types): Extension {
  const source = async (context: CompletionContext): Promise<CompletionResult | null> => {
    const word = context.matchBefore(/[\w$]*/)!
    const dot = context.state.sliceDoc(word.from - 1, word.from) === '.'
    if (!context.explicit && word.from === word.to && !dot) return null
    const items = await types.completions(context.state.doc.toString(), context.pos)
    if (!items || context.aborted) return null
    return { from: word.from, options: items.map((i) => ({ label: i.label, type: i.type })), validFor: /^[\w$]*$/ }
  }
  return EditorState.languageData.of(() => [{ autocomplete: source }])
}

// Where each line runs (#1388): a stripe in the gutter, its meaning in its title (and the legend under the editor).
const WHERE: Record<Where, string> = { server: 'Server only', both: 'Server, then the browser', live: 'Updated in the browser' }
class WhereMarker extends GutterMarker {
  constructor(readonly where: Where) {
    super()
  }
  eq(other: WhereMarker) {
    return other.where === this.where
  }
  toDOM() {
    const el = document.createElement('span')
    el.className = 'cm-where cm-where-' + this.where
    el.title = WHERE[this.where]
    return el
  }
}
const markers = Object.fromEntries(Object.keys(WHERE).map((w) => [w, new WhereMarker(w as Where)])) as Record<Where, WhereMarker>
const setWhere = StateEffect.define<Record<number, Where>>()
const whereField = StateField.define<RangeSet<GutterMarker>>({
  create: () => RangeSet.empty,
  update(set, tr) {
    for (const e of tr.effects) {
      if (!e.is(setWhere)) continue
      const doc = tr.state.doc
      return RangeSet.of(
        Object.entries(e.value)
          .filter(([line]) => Number(line) <= doc.lines)
          .map(([line, w]) => markers[w].range(doc.line(Number(line)).from)),
        true,
      )
    }
    return tr.docChanged ? set.map(tr.changes) : set
  },
})
const whereGutter = [whereField, gutter({ class: 'cm-where-gutter', markers: (view) => view.state.field(whereField) })]

export function createEditor(area: HTMLTextAreaElement, changed: (source: string) => void, keys: KeyBinding[] = [], types?: Types): Editor {
  let quiet = false // a set() from the page: not an edit to report back
  const wrapping = new Compartment()
  const extensions: Extension[] = [
    basicSetup,
    Prec.highest(keymap.of(keys)), // the page's keys win over basicSetup's (its Mod-Enter inserts a line)
    keymap.of([indentWithTab]),
    html({ autoCloseTags: true }),
    syntaxHighlighting(colours),
    tscl(/@(?:if|else if|else|for|empty|switch|case|default|let)\b/g, 'cm-tscl-block'),
    tscl(/\{\{[^]*?\}\}/g, 'cm-tscl-hole'),
    lintGutter(),
    whereGutter,
    ...(types ? [hoverFrom(types), completionsFrom(types)] : []),
    wrapping.of([]),
    theme,
    EditorView.contentAttributes.of({ tabindex: '0', 'aria-label': 'Component source', 'aria-describedby': 'repl-keys', autocapitalize: 'off', spellcheck: 'false' }),
    EditorView.updateListener.of((u) => {
      if (!u.docChanged) return
      area.value = u.state.doc.toString()
      if (!quiet) changed(area.value)
    }),
  ]
  // Both kinds of marks, shown together: the compile error, and TypeScript's.
  let compileMarks: Diagnostic[] = []
  let typeMarks: Diagnostic[] = []
  let noteMarks: Diagnostic[] = []
  const mark = () => view.dispatch(setDiagnostics(view.state, [...compileMarks, ...noteMarks, ...typeMarks]))
  /** The span at a 1-based line and column: at least one character, or the whole line where the column is at its end. */
  const spanAt = (lineNo: number, column: number) => {
    const doc = view.state.doc
    const line = doc.line(Math.min(Math.max(1, lineNo), doc.lines))
    const from = Math.min(line.from + Math.max(0, column - 1), line.to)
    const to = from < line.to ? from + 1 : line.to
    return { from: to === from ? line.from : from, to }
  }
  const view = new EditorView({ state: EditorState.create({ doc: area.value, extensions }) })
  area.hidden = true
  area.after(view.dom)
  return {
    view,
    get: () => view.state.doc.toString(),
    set(source) {
      quiet = true
      // Its own undo step, never merged with an edit just before it
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: source }, annotations: isolateHistory.of('full') })
      quiet = false
    },
    edit(source) {
      const line = view.state.doc.lineAt(view.state.selection.main.head).number
      const changes = { from: 0, to: view.state.doc.length, insert: source }
      const next = view.state.update({ changes }).state.doc
      const at = next.line(Math.min(line, next.lines)).from
      view.dispatch({ changes, selection: { anchor: at }, annotations: isolateHistory.of('full'), userEvent: 'input.format', scrollIntoView: true })
    },
    wrap(on) {
      view.dispatch({ effects: wrapping.reconfigure(on ? EditorView.lineWrapping : []) })
    },
    where(lines) {
      view.dispatch({ effects: setWhere.of(lines) })
    },
    typeErrors(list) {
      const end = view.state.doc.length
      typeMarks = list.filter((d) => d.to <= end).map((d) => ({ from: d.from, to: d.to, severity: 'error', message: d.message, source: 'TypeScript' }))
      mark()
    },
    error(message) {
      const at = message?.match(/^(\d+):(\d+) ([^]*)$/)
      if (!message || !at) {
        compileMarks = []
        mark()
        return
      }
      compileMarks = [{ ...spanAt(Number(at[1]), Number(at[2])), severity: 'error', message: at[3]! }]
      typeMarks = [] // for code that no longer compiles
      noteMarks = []
      mark()
    },
    notes(list) {
      noteMarks = list.map((n) => ({ ...spanAt(n.line, n.column), severity: n.severity, message: n.message, source: n.rule ? `clarusjs (${n.rule})` : 'clarusjs' }))
      mark()
    },
  }
}

/** The styles.css file's editor (#1389): the same look and keys, CSS's language; `changed` runs after each edit. */
export function createCssEditor(area: HTMLTextAreaElement, changed: (text: string) => void, keys: KeyBinding[] = []) {
  let quiet = false
  const wrapping = new Compartment()
  const view = new EditorView({
    state: EditorState.create({
      doc: area.value,
      extensions: [
        basicSetup,
        Prec.highest(keymap.of(keys)),
        keymap.of([indentWithTab]),
        css(),
        syntaxHighlighting(colours),
        wrapping.of([]),
        theme,
        EditorView.contentAttributes.of({ tabindex: '0', 'aria-label': 'styles.css', 'aria-describedby': 'repl-keys', autocapitalize: 'off', spellcheck: 'false' }),
        EditorView.updateListener.of((u) => {
          if (!u.docChanged) return
          area.value = u.state.doc.toString()
          if (!quiet) changed(area.value)
        }),
      ],
    }),
  })
  area.hidden = true
  area.after(view.dom)
  return {
    view,
    get: () => view.state.doc.toString(),
    set(text: string) {
      quiet = true
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text }, annotations: isolateHistory.of('full') })
      quiet = false
    },
    wrap(on: boolean) {
      view.dispatch({ effects: wrapping.reconfigure(on ? EditorView.lineWrapping : []) })
    },
  }
}
