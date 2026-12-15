// Toggle and callout blocks (#1186), each opt-in. Both render plain HTML (on the server, and as the value); in the
// browser a node view adds their button: the toggle's chevron, the callout's emoji.
import { lift, setBlockType, wrapIn } from 'prosemirror-commands'
import { textblockTypeInputRule } from 'prosemirror-inputrules'
import type { Node } from 'prosemirror-model'
import { Plugin, type Command, type EditorState } from 'prosemirror-state'
import type { EditorView, NodeView } from 'prosemirror-view'
import { defineExtension, type Extension } from '../core/extension.ts'

/** The nearest node named `name` around the selection: its position and node, or null. */
const around = (state: EditorState, name: string) => {
  const { $from } = state.selection
  for (let d = $from.depth; d > 0; d--) if ($from.node(d).type.name === name) return { pos: $from.before(d), node: $from.node(d) }
  return null
}

/** A button inside a node view: not editable, and pressing it keeps the caret where it is. */
function viewButton(part: string, onClick: () => void) {
  const button = document.createElement('button')
  button.type = 'button'
  button.dataset.part = part
  button.contentEditable = 'false'
  button.addEventListener('mousedown', (e) => e.preventDefault())
  button.addEventListener('click', onClick)
  return button
}
const ownView = (dom: HTMLElement, button: HTMLElement, contentDOM: HTMLElement, sync: (n: Node) => void, type: Node['type']): NodeView => ({
  dom, contentDOM,
  update: (n) => n.type === type && (sync(n), true),
  stopEvent: (e) => button.contains(e.target as globalThis.Node),
  ignoreMutation: (m) => button.contains(m.target) || (m.type === 'attributes' && m.target === dom),
})

/** Opens or closes the toggle around the selection. */
const fold: Command = (state, dispatch) => {
  const t = around(state, 'toggle')
  if (!t) return false
  dispatch?.(state.tr.setNodeAttribute(t.pos, 'open', !t.node.attrs.open))
  return true
}

/**
 * Toggle: blocks that fold under their first one, the summary. `<div data-toggle="open|closed">`, its open state an
 * attribute (folding is styling: hide all but the first block while closed). The command `toggle` wraps the selected
 * blocks (or lifts them out of a toggle), `fold` opens or closes the one with the caret (Mod-Alt-Enter), and in the
 * browser a chevron button (`data-part="toggle-button"`, `aria-expanded`) does too.
 * @see https://clarusjs.com/guide/editor-composer#blocks
 */
export const toggle = defineExtension({
  name: 'toggle',
  nodes: {
    toggle: {
      content: 'block+', group: 'block', defining: true,
      attrs: { open: { default: true, validate: 'boolean' } },
      parseDOM: [{ tag: 'div[data-toggle]', getAttrs: (el) => ({ open: (el as HTMLElement).getAttribute('data-toggle') !== 'closed' }) }],
      render: (node: Node) => ['div', { 'data-toggle': node.attrs.open ? 'open' : 'closed' }, 0],
    },
  },
  commands: (schema) => ({
    toggle: (): Command => (state, dispatch) => (around(state, 'toggle') ? lift(state, dispatch) : wrapIn(schema.nodes.toggle!)(state, dispatch)),
    fold: () => fold,
  }),
  keys: () => ({ 'Mod-Alt-Enter': fold }),
  plugins: (schema) => [new Plugin({
    props: {
      nodeViews: {
        toggle: (node: Node, view: EditorView, getPos: () => number | undefined) => {
          const dom = document.createElement('div')
          const content = document.createElement('div')
          content.dataset.part = 'toggle-content'
          let current = node
          const button = viewButton('toggle-button', () => {
            const pos = getPos()
            if (pos !== undefined) view.dispatch(view.state.tr.setNodeAttribute(pos, 'open', !current.attrs.open))
          })
          const sync = (n: Node) => {
            current = n
            dom.dataset.toggle = n.attrs.open ? 'open' : 'closed'
            button.setAttribute('aria-expanded', String(n.attrs.open))
            button.setAttribute('aria-label', n.attrs.open ? 'Fold' : 'Unfold')
          }
          sync(node)
          dom.append(button, content)
          return ownView(dom, button, content, sync, schema.nodes.toggle!)
        },
      },
    },
  })],
})

const EMOJI = ['💡', '📌', '⚠️', '✅']
/**
 * Callout: a line of text with an emoji, `<aside data-callout="emoji">`. The command `callout(attrs?)` makes one
 * (with `{ emoji }`, or `emoji`'s default), sets the emoji of the one with the caret, or with no emoji turns it back
 * into a paragraph; `! ` at a line's start makes one. In the browser the emoji is a button
 * (`data-part="callout-emoji"`, labelled) that calls `pick(current, set)`, or by default moves to the next of
 * 💡 📌 ⚠️ ✅.
 * @example
 * callout({ emoji: '💡', pick: (current, set, button) => openEmojiPicker(button, set) })
 * @see https://clarusjs.com/guide/editor-composer#blocks
 */
export function callout(options: { emoji?: string; pick?: (current: string, set: (emoji: string) => void, button: HTMLElement) => void } = {}): Extension {
  const emoji = options.emoji ?? EMOJI[0]!
  return defineExtension({
    name: 'callout',
    nodes: {
      callout: {
        content: 'inline*', group: 'block', defining: true,
        attrs: { emoji: { default: emoji, validate: 'string' } },
        parseDOM: [{ tag: 'aside[data-callout]', getAttrs: (el) => ({ emoji: (el as HTMLElement).getAttribute('data-callout') || emoji }) }],
        render: (node: Node) => ['aside', { 'data-callout': node.attrs.emoji as string }, 0],
      },
    },
    commands: (schema) => ({
      callout: (attrs?: { emoji?: string }): Command => (state, dispatch) => {
        const c = around(state, 'callout')
        if (c && !attrs?.emoji) return setBlockType(schema.nodes.paragraph!)(state, dispatch)
        if (c) {
          dispatch?.(state.tr.setNodeAttribute(c.pos, 'emoji', attrs!.emoji))
          return true
        }
        return setBlockType(schema.nodes.callout!, { emoji: attrs?.emoji ?? emoji })(state, dispatch)
      },
    }),
    inputRules: (schema) => [textblockTypeInputRule(/^!\s$/, schema.nodes.callout!, { emoji })],
    plugins: (schema) => [new Plugin({
      props: {
        nodeViews: {
          callout: (node: Node, view: EditorView, getPos: () => number | undefined) => {
            const dom = document.createElement('aside')
            const content = document.createElement('div')
            content.dataset.part = 'callout-text'
            let current = node
            const set = (next: string) => {
              const pos = getPos()
              if (pos !== undefined && next) view.dispatch(view.state.tr.setNodeAttribute(pos, 'emoji', next))
            }
            const button: HTMLButtonElement = viewButton('callout-emoji', () => {
              const now = current.attrs.emoji as string
              if (options.pick) options.pick(now, set, button)
              else set(EMOJI[(EMOJI.indexOf(now) + 1) % EMOJI.length]!)
            })
            const sync = (n: Node) => {
              current = n
              dom.dataset.callout = n.attrs.emoji
              button.textContent = n.attrs.emoji
              button.setAttribute('aria-label', `Callout icon ${n.attrs.emoji}: pick another`)
            }
            sync(node)
            dom.append(button, content)
            return ownView(dom, button, content, sync, schema.nodes.callout!)
          },
        },
      },
    })],
  })
}
