// The playground's editor (#1386): CodeMirror 6 over the page's textarea, which it hides and keeps in step (the
// textarea is the editor before this loads, and what's typed there is kept). HTML highlighting with clarusjs's own
// syntax marked on top ({{ }}, @if / @for blocks), compile errors as diagnostics on their line, and Tab that indents
// (Esc, then Tab, leaves the editor, as CodeMirror does with indentWithTab).
import { indentWithTab, isolateHistory } from '@codemirror/commands'
import { html } from '@codemirror/lang-html'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { lintGutter, setDiagnostics } from '@codemirror/lint'
import { Compartment, EditorState, type Extension } from '@codemirror/state'
import { Decoration, type DecorationSet, EditorView, type KeyBinding, keymap, MatchDecorator, ViewPlugin, type ViewUpdate } from '@codemirror/view'
import { tags as t } from '@lezer/highlight'
import { basicSetup } from 'codemirror'

// The colours come from the chosen theme (editor-themes.ts), as --ed-* custom properties on the editor's box.
const colours = HighlightStyle.define([
  { tag: [t.tagName, t.angleBracket], color: 'var(--ed-tag)' },
  { tag: t.attributeName, color: 'var(--ed-attr)' },
  { tag: [t.string, t.attributeValue], color: 'var(--ed-string)' },
  { tag: t.comment, color: 'var(--ed-comment)', fontStyle: 'italic' },
  { tag: [t.keyword, t.controlKeyword, t.definitionKeyword, t.modifier], color: 'var(--ed-keyword)' },
  { tag: [t.function(t.variableName), t.function(t.propertyName)], color: 'var(--ed-bind)' },
  { tag: [t.number, t.bool, t.null], color: 'var(--ed-literal)' },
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
  /** Mark a compile error ("line:col message") on its line, or clear the marks. */
  error(message: string | null): void
}

/** Put the editor in place of `area`, starting from its text; `changed` runs after each edit made by typing. */
export function createEditor(area: HTMLTextAreaElement, changed: (source: string) => void, keys: KeyBinding[] = []): Editor {
  let quiet = false // a set() from the page: not an edit to report back
  const wrapping = new Compartment()
  const extensions: Extension[] = [
    basicSetup,
    keymap.of([...keys, indentWithTab]),
    html({ autoCloseTags: true }),
    syntaxHighlighting(colours),
    tscl(/@(?:if|else if|else|for|empty|switch|case|default|let)\b/g, 'cm-tscl-block'),
    tscl(/\{\{[^]*?\}\}/g, 'cm-tscl-hole'),
    lintGutter(),
    wrapping.of([]),
    theme,
    EditorView.contentAttributes.of({ tabindex: '0', 'aria-label': 'Component source', 'aria-describedby': 'repl-keys', autocapitalize: 'off', spellcheck: 'false' }),
    EditorView.updateListener.of((u) => {
      if (!u.docChanged) return
      area.value = u.state.doc.toString()
      if (!quiet) changed(area.value)
    }),
  ]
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
    error(message) {
      const at = message?.match(/^(\d+):(\d+) ([^]*)$/)
      if (!message || !at) {
        view.dispatch(setDiagnostics(view.state, []))
        return
      }
      const doc = view.state.doc
      const line = doc.line(Math.min(Math.max(1, Number(at[1])), doc.lines))
      const from = Math.min(line.from + Math.max(0, Number(at[2]) - 1), line.to)
      // At least one character, or the whole line where the column is at its end.
      const to = from < line.to ? from + 1 : line.to
      view.dispatch(setDiagnostics(view.state, [{ from: to === from ? line.from : from, to, severity: 'error', message: at[3] }]))
    },
  }
}
