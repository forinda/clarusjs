// Ghost text (#1146): after a pause in typing, a continuation from suggest() shows at the caret as a widget
// (data-part="ghost"), never in the document. Tab accepts it, Escape dismisses it, and any change, caret move or
// composition dismisses it (and aborts a request still running).
import { Plugin, PluginKey, type Command, type EditorState } from 'prosemirror-state'
import { Decoration, DecorationSet } from 'prosemirror-view'
import { defineExtension, type Extension } from '../core/extension.ts'

type Ghost = { text: string; pos: number } | null
const key = new PluginKey<Ghost>('ghostText')
let uid = 0

const accept: Command = (state, dispatch) => {
  const ghost = key.getState(state)
  if (!ghost?.text) return false
  dispatch?.(state.tr.insertText(ghost.text, ghost.pos).setMeta(key, null).scrollIntoView())
  return true
}
const dismiss: Command = (state, dispatch) => {
  if (!key.getState(state)) return false
  dispatch?.(state.tr.setMeta(key, null).setMeta('addToHistory', false))
  return true
}

/**
 * Ghost text: after `delay` ms (600) without typing, at an empty selection, `suggest(before, signal)` gives the
 * continuation of the text before the caret (a promise, or a stream as an async iterable of chunks). It shows grey at
 * the caret (`data-part="ghost"`), described to screen readers by a hint (`aria-describedby`). Tab (or the command
 * `acceptGhost`) inserts it; Escape (`dismissGhost`), typing, moving the caret or composing dismisses it. A plugin
 * added with `addPlugin` (an open suggestion list) sees Tab first.
 * @example
 * ghostText({ suggest: (before, signal) => fetch('/complete', { method: 'POST', body: before, signal }).then((r) => r.text()) })
 * @see https://clarusjs.com/guide/editor-composer#extensions
 */
export function ghostText(options: { suggest: (before: string, signal: AbortSignal) => Promise<string> | AsyncIterable<string>; delay?: number }): Extension {
  const delay = options.delay ?? 600
  const hintId = `cl-ghost-hint-${++uid}`
  return defineExtension({
    name: 'ghostText',
    commands: () => ({ acceptGhost: () => accept, dismissGhost: () => dismiss }),
    keys: () => ({ Tab: accept, Escape: dismiss }),
    plugins: () => [new Plugin<Ghost>({
      key,
      state: {
        init: () => null,
        apply: (tr, ghost) => {
          const meta = tr.getMeta(key) as Ghost | undefined
          if (meta !== undefined) return meta
          return tr.docChanged || tr.selectionSet ? null : ghost
        },
      },
      props: {
        decorations: (state) => {
          const ghost = key.getState(state)
          if (!ghost?.text) return null
          const span = document.createElement('span')
          span.dataset.part = 'ghost'
          span.setAttribute('aria-hidden', 'true')
          span.textContent = ghost.text
          return DecorationSet.create(state.doc, [Decoration.widget(ghost.pos, span, { side: 1, key: `ghost:${ghost.text}` })])
        },
        attributes: (state): Record<string, string> => (key.getState(state)?.text ? { 'aria-describedby': hintId } : {}),
        handleDOMEvents: { compositionstart: (view) => (dismiss(view.state, view.dispatch), false) },
      },
      view: (view) => {
        const hint = document.createElement('span')
        hint.id = hintId
        hint.hidden = true
        view.dom.after(hint)
        let timer: ReturnType<typeof setTimeout> | undefined
        let controller: AbortController | undefined
        const cancel = () => {
          clearTimeout(timer)
          controller?.abort()
          controller = undefined
        }
        const ask = async (state: EditorState) => {
          const pos = state.selection.from
          const before = state.doc.textBetween(0, pos, '\n')
          controller = new AbortController()
          const { signal } = controller
          const show = (text: string) => {
            if (signal.aborted || view.state.selection.from !== pos || !view.state.doc.eq(state.doc)) return
            view.dispatch(view.state.tr.setMeta(key, text ? { text, pos } : null).setMeta('addToHistory', false))
          }
          try {
            const answer = options.suggest(before, signal)
            if (typeof answer === 'object' && answer !== null && Symbol.asyncIterator in answer) {
              let text = ''
              for await (const chunk of answer) {
                if (signal.aborted) return
                show((text += chunk))
              }
            } else show(await answer)
          } catch {
            // a failed or aborted request shows nothing
          }
        }
        return {
          update: (v, prev) => {
            const ghost = key.getState(v.state)
            hint.textContent = ghost?.text ? `Suggestion: ${ghost.text}. Tab to accept, Escape to dismiss.` : ''
            if (v.state.doc.eq(prev.doc) && v.state.selection.eq(prev.selection)) return
            cancel()
            if (!v.state.selection.empty || !v.state.doc.textContent || v.composing || !v.editable) return
            timer = setTimeout(() => ask(v.state), delay)
          },
          destroy: () => {
            cancel()
            hint.remove()
          },
        }
      },
    })],
  })
}
