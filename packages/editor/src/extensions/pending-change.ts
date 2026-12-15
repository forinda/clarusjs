// Pending changes (#1147): a proposed replacement for a range (an AI rewrite), shown as a word diff over the text
// (data-part="diff-delete" on what goes, "diff-insert" widgets for what comes) while the editor is read-only. The
// document keeps the original until accept(), one undoable step; reject() restores the selection.
import { Plugin, PluginKey, TextSelection, type EditorState } from 'prosemirror-state'
import { Decoration, DecorationSet, type EditorView } from 'prosemirror-view'
import type { Editor } from '../core/editor.ts'
import { defineExtension } from '../core/extension.ts'

type Pending = { from: number; to: number; text: string; selection: { from: number; to: number } } | null
const key = new PluginKey<Pending>('pendingChange')

/** A word diff: what stays, goes and comes, a run of changes (whitespace between them included) as one delete and one insert. */
export function wordDiff(before: string, after: string): { type: 'same' | 'delete' | 'insert'; text: string }[] {
  const a = before.split(/(\s+)/).filter(Boolean)
  const b = after.split(/(\s+)/).filter(Boolean)
  // ponytail: an O(n·m) LCS table, fine for a selection's words; Myers' diff if whole documents are proposed
  const lcs = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0))
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) lcs[i]![j] = a[i] === b[j] ? lcs[i + 1]![j + 1]! + 1 : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!)
  const ops: { type: 'same' | 'delete' | 'insert'; text: string }[] = []
  let i = 0
  let j = 0
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) ops.push({ type: 'same', text: a[i++]! }), j++
    else if (j < b.length && (i === a.length || lcs[i]![j + 1]! >= lcs[i + 1]![j]!)) ops.push({ type: 'insert', text: b[j++]! })
    else ops.push({ type: 'delete', text: a[i++]! })
  }
  // whitespace kept between two changes joins them; then each run of changes is one delete and one insert
  const out: typeof ops = []
  let del = ''
  let ins = ''
  const flush = () => {
    if (del) out.push({ type: 'delete', text: del })
    if (ins) out.push({ type: 'insert', text: ins })
    del = ins = ''
  }
  ops.forEach((op, k) => {
    const between = op.type === 'same' && !op.text.trim() && (del || ins) && ops.slice(k + 1).find((o) => o.type !== 'same' || o.text.trim())?.type !== 'same' && k < ops.length - 1
    if (op.type === 'delete' || between) del += op.text
    if (op.type === 'insert' || between) ins += op.text
    if (op.type === 'same' && !between) flush(), out.push(op)
  })
  flush()
  return out
}

function decorations(state: EditorState, p: NonNullable<Pending>) {
  const decos: Decoration[] = []
  let pos = p.from
  for (const op of wordDiff(state.doc.textBetween(p.from, p.to), p.text)) {
    if (op.type === 'insert') {
      const span = document.createElement('span')
      span.dataset.part = 'diff-insert'
      span.textContent = op.text
      decos.push(Decoration.widget(pos, span, { side: 1, key: `ins:${pos}:${op.text}` }))
      continue
    }
    if (op.type === 'delete') decos.push(Decoration.inline(pos, pos + op.text.length, { 'data-part': 'diff-delete' }))
    pos += op.text.length
  }
  return DecorationSet.create(state.doc, decos)
}

function accept(view: EditorView): boolean {
  const p = key.getState(view.state)
  if (!p) return false
  const tr = view.state.tr.setMeta(key, null)
  tr.insertText(p.text, p.from, p.to)
  view.dispatch(tr.setSelection(TextSelection.create(tr.doc, p.from, p.from + p.text.length)).scrollIntoView())
  view.focus()
  return true
}
function reject(view: EditorView): boolean {
  const p = key.getState(view.state)
  if (!p) return false
  const tr = view.state.tr.setMeta(key, null).setMeta('addToHistory', false)
  view.dispatch(tr.setSelection(TextSelection.create(tr.doc, p.selection.from, p.selection.to)))
  view.focus()
  return true
}

/**
 * Pending changes: what `propose()` needs. While a change is pending the editor is read-only (still focusable), and
 * Mod-Enter accepts it, Escape rejects it.
 * @see https://clarusjs.com/guide/editor-composer#extensions
 */
export const pendingChanges = defineExtension({
  name: 'pendingChanges',
  plugins: () => [new Plugin<Pending>({
    key,
    state: {
      init: () => null,
      apply: (tr, p) => {
        const meta = tr.getMeta(key) as Pending | undefined
        if (meta !== undefined) return meta
        return p && { ...p, from: tr.mapping.map(p.from), to: tr.mapping.map(p.to, -1) }
      },
    },
    props: {
      editable: (state) => !key.getState(state),
      attributes: (state): Record<string, string> => (key.getState(state) ? { tabindex: '0', 'aria-readonly': 'true', 'data-pending': '' } : {}),
      decorations: (state) => {
        const p = key.getState(state)
        return p ? decorations(state, p) : null
      },
      // keydown, not handleKeyDown: a read-only view runs no key handlers
      handleDOMEvents: {
        keydown: (view, e) => {
          if (!key.getState(view.state)) return false
          const done = e.key === 'Enter' && (e.metaKey || e.ctrlKey) ? accept(view) : e.key === 'Escape' ? reject(view) : false
          if (done) e.preventDefault()
          return done
        },
      },
    },
  })],
})

/**
 * Proposes `source` (text, or a stream of chunks) in place of `range`, shown as a word diff until `accept()` (one undo
 * step: the value changes only then) or `reject()` (the selection back as it was). `done` settles when the stream
 * ends. Needs the `pendingChanges` extension; a range inside one textblock.
 * @example
 * const change = propose(editor, editor.view.state.selection, rewrite(selected))
 * @see https://clarusjs.com/guide/editor-composer#extensions
 */
export function propose(editor: Editor, range: { from: number; to: number }, source: string | AsyncIterable<string>) {
  const { view } = editor
  if (!view.state.plugins.some((p) => p.spec.key === key)) throw new Error('@clarusjs/editor: propose() needs the pendingChanges extension')
  const { from, to } = view.state.selection
  const show = (text: string) => {
    const p = key.getState(view.state)
    view.dispatch(view.state.tr.setMeta(key, { from: p?.from ?? range.from, to: p?.to ?? range.to, text, selection: p?.selection ?? { from, to } }).setMeta('addToHistory', false))
  }
  let live = true
  show(typeof source === 'string' ? source : '')
  view.dom.focus() // read-only now: keep the focus for Mod-Enter and Escape
  const done = (async () => {
    if (typeof source === 'string') return
    let text = ''
    for await (const chunk of source) {
      if (!live || !key.getState(view.state)) return
      show((text += chunk))
    }
  })()
  return {
    done,
    accept: () => ((live = false), accept(view)),
    reject: () => ((live = false), reject(view)),
  }
}
