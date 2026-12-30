// The usual blocks (#1143): headings, bullet, ordered and task lists, blockquote, strikethrough, horizontal rule and
// image, each with its commands and keys; markdownShortcuts brings their input rules when they're in the editor.
// Each is opt-in; richTextExtensions() lists them all for a document editor.
import { attrValue, UNSAFE_URL } from 'clarusjs/runtime'
import { lift, setBlockType, toggleMark, wrapIn } from 'prosemirror-commands'
import type { Node, NodeType, Schema } from 'prosemirror-model'
import { liftListItem, sinkListItem, splitListItem, wrapInList } from 'prosemirror-schema-list'
import type { Command, EditorState } from 'prosemirror-state'
import type { Extension, MarkdownWriter } from '../core/extension.ts'
import { defineExtension } from '../core/extension.ts'
import { base } from './base.ts'
import { codeBlock } from './code-block.ts'
import { history } from './history.ts'
import { link } from './link.ts'
import { markdownShortcuts } from './markdown-shortcuts.ts'
import { bold, code, italic } from './marks.ts'
import { placeholder } from './placeholder.ts'

/** The nearest node of `type` around the selection: its depth, or -1. */
const depthOf = (state: EditorState, type: NodeType | undefined) => {
  const { $from } = state.selection
  for (let d = $from.depth; d > 0; d--) if ($from.node(d).type === type) return d
  return -1
}

/** heading()'s extension: its commands typed. */
type HeadingExtension = Extension<{ heading: (level?: number) => Command; paragraph: () => Command }>
const headings = new Map<string, HeadingExtension>()
/**
 * Headings, `<h1>` to `<h6>`, of the levels given (1 to 3 by default; a level outside them is refused, by the
 * server too): the commands `heading(level)` and `paragraph()`, Mod-Alt-<level>, and `## ` as you type.
 * @example
 * editor(el, { extensions: [base, heading({ levels: [2, 3] }), markdownShortcuts] })
 * @see https://clarusjs.com/guide/editor-composer#blocks
 */
export function heading(options: { levels?: number[] } = {}): HeadingExtension {
  const levels = [...new Set(options.levels ?? [1, 2, 3])].filter((l) => l >= 1 && l <= 6).sort()
  const key = levels.join()
  let ext = headings.get(key)
  if (ext) return ext
  ext = defineExtension({
    name: 'heading',
    nodes: {
      heading: {
        content: 'inline*', group: 'block', defining: true, levels,
        attrs: { level: { default: levels[0], validate: (v: unknown) => { if (!levels.includes(v as number)) throw new RangeError(`heading level ${String(v)} isn't one of ${key}`) } } },
        parseDOM: levels.map((level) => ({ tag: `h${level}`, attrs: { level } })),
        render: (node: Node) => [`h${node.attrs.level}`, 0],
        markdown: (node, out) => `${'#'.repeat(node.attrs.level)} ${out.inline(node)}`,
      },
    },
    commands: (schema) => ({
      heading: (level: number = levels[0]!): Command => (state, dispatch) => levels.includes(level) && setBlockType(schema.nodes.heading!, { level })(state, dispatch),
      paragraph: (): Command => setBlockType(schema.nodes.paragraph!),
    }),
    keys: (schema) => Object.fromEntries(levels.map((level) => [`Mod-Alt-${level}`, setBlockType(schema.nodes.heading!, { level })])),
    // active('heading', 2) is level 2 only (a toolbar's H1, H2, H3 each pressed for its own); active('heading') any
    active: (schema) => ({
      heading: ({ selection: { $from } }, level?: number) =>
        $from.parent.type === schema.nodes.heading && (level === undefined || $from.parent.attrs.level === level),
    }),
  })
  headings.set(key, ext)
  return ext
}

/**
 * Blockquote: the command `blockquote` wraps the selected blocks, or lifts them out of one; `> ` as you type.
 * @see https://clarusjs.com/guide/editor-composer#blocks
 */
export const blockquote = defineExtension({
  name: 'blockquote',
  nodes: { blockquote: { content: 'block+', group: 'block', defining: true, parseDOM: [{ tag: 'blockquote' }], render: () => ['blockquote', 0], markdown: (node, out) => out.blocks(node).split('\n').map((l) => (l ? `> ${l}` : '>')).join('\n') } },
  commands: (schema) => ({
    blockquote: (): Command => (state, dispatch) => (depthOf(state, schema.nodes.blockquote) > 0 ? lift(state, dispatch) : wrapIn(schema.nodes.blockquote!)(state, dispatch)),
  }),
  keys: (schema) => ({ 'Mod-Shift-.': wrapIn(schema.nodes.blockquote!) }),
})

/**
 * Strikethrough (`<s>`): Mod-Shift-x, the command `strike`, and `~~text~~` as you type.
 * @see https://clarusjs.com/guide/editor-composer#blocks
 */
export const strike = defineExtension({
  name: 'strike',
  marks: { strike: { parseDOM: [{ tag: 's' }, { tag: 'del' }, { tag: 'strike' }, { style: 'text-decoration=line-through' }, { style: 'text-decoration-line=line-through' }], render: () => ['s', 0], markdown: { open: '~~', close: '~~' } } },
  commands: (schema) => ({ strike: () => toggleMark(schema.marks.strike!) }),
  keys: (schema) => ({ 'Mod-Shift-x': toggleMark(schema.marks.strike!) }),
})

/**
 * Horizontal rule (`<hr>`): the command `horizontalRule`, and `---` on a line of its own as you type.
 * @see https://clarusjs.com/guide/editor-composer#blocks
 */
export const horizontalRule = defineExtension({
  name: 'horizontalRule',
  nodes: { horizontal_rule: { group: 'block', parseDOM: [{ tag: 'hr' }], render: () => ['hr'], markdown: () => '---' } },
  commands: (schema) => ({
    horizontalRule: (): Command => (state, dispatch) => {
      dispatch?.(state.tr.replaceSelectionWith(schema.nodes.horizontal_rule!.create()).scrollIntoView())
      return true
    },
  }),
})

const safeSrc = (src: unknown): src is string => typeof src === 'string' && src.trim() !== '' && attrValue('src', src, 'img') !== UNSAFE_URL
/**
 * Images (inline `<img>`): `src` passes clarusjs's URL check wherever it comes from, as a link's href does, so a
 * `javascript:` image is dropped when parsed and refused by the command and by `validate()`. The command
 * `image({ src, alt })`.
 * @see https://clarusjs.com/guide/editor-composer#blocks
 */
export const image = defineExtension({
  name: 'image',
  nodes: {
    image: {
      inline: true, group: 'inline', draggable: true,
      attrs: { src: {}, alt: { default: '' } },
      parseDOM: [{ tag: 'img[src]', getAttrs: (el) => { const src = (el as HTMLElement).getAttribute('src'); return safeSrc(src) ? { src, alt: (el as HTMLElement).getAttribute('alt') ?? '' } : false } }],
      render: (node: Node) => ['img', { src: node.attrs.src as string, alt: node.attrs.alt as string }],
      markdown: (node, out) => `![${out.escape(node.attrs.alt as string)}](${out.url(node.attrs.src as string)})`,
    },
  },
  commands: (schema) => ({
    image: ({ src, alt = '' }: { src: string; alt?: string }): Command => (state, dispatch) => {
      if (!safeSrc(src)) return false
      dispatch?.(state.tr.replaceSelectionWith(schema.nodes.image!.create({ src, alt })).scrollIntoView())
      return true
    },
  }),
})

/** Every line after the first indented by `by` (a list item's later lines, under its marker). */
const hang = (text: string, by: string) => text.replace(/\n(?=.)/g, '\n' + by)
/** A list's items in Markdown: each under its marker, its later lines hung under the marker's width (a tight list). */
const items = (list: Node, out: MarkdownWriter, marker: (item: Node, i: number) => string) => {
  const lines: string[] = []
  list.forEach((item, _, i) => {
    const m = marker(item, i)
    lines.push(m + hang(out.blocks(item, '\n'), ' '.repeat(m.length)))
  })
  return lines.join('\n')
}

/** Enter, Tab and Shift-Tab for the item type `item`, when the selection is in one (nearest first). */
function itemKeys(item: (schema: Schema) => NodeType | undefined, attrs?: Record<string, unknown>) {
  return (schema: Schema): Record<string, Command> => {
    const nearest = (state: EditorState) => {
      const { $from } = state.selection
      for (let d = $from.depth; d > 0; d--) {
        const t = $from.node(d).type
        if (t.spec.listItem) return t === item(schema) ? t : undefined
      }
    }
    const on = (run: (type: NodeType) => Command): Command => (state, dispatch, view) => {
      const type = nearest(state)
      return !!type && run(type)(state, dispatch, view)
    }
    return {
      // an empty item at the end leaves the list (here, rather than falling through to the editor's own Enter)
      Enter: on((type) => (state, dispatch) => splitListItem(type, attrs)(state, dispatch) || (state.selection.$from.parent.content.size === 0 && liftListItem(type)(state, dispatch))),
      Tab: on((type) => sinkListItem(type)),
      'Shift-Tab': on((type) => liftListItem(type)),
    }
  }
}
/** A list command: wraps the selection in `list`, or lifts it out when it's already in one. */
const toggleList = (schema: Schema, list: NodeType, item: NodeType, attrs?: Record<string, unknown>): Command => (state, dispatch) =>
  depthOf(state, list) > 0 ? liftListItem(item)(state, dispatch) : wrapInList(list, attrs)(state, dispatch)

/**
 * List items, for bullet and ordered lists: Enter starts the next item (or, in an empty one, leaves the list), Tab
 * nests it and Shift-Tab lifts it.
 * @see https://clarusjs.com/guide/editor-composer#blocks
 */
export const listItem = defineExtension({
  name: 'listItem',
  nodes: { list_item: { content: 'paragraph block*', defining: true, listItem: true, parseDOM: [{ tag: 'li' }], render: () => ['li', 0] } },
  keys: itemKeys((schema) => schema.nodes.list_item),
})

/**
 * Bullet list (`<ul>`): the command `bulletList`, Mod-Shift-8, and `- ` as you type. Needs `listItem`.
 * @see https://clarusjs.com/guide/editor-composer#blocks
 */
export const bulletList = defineExtension({
  name: 'bulletList',
  requires: ['listItem'],
  nodes: { bullet_list: { content: 'list_item+', group: 'block', parseDOM: [{ tag: 'ul' }], render: () => ['ul', 0], markdown: (node, out) => items(node, out, () => '- ') } },
  commands: (schema) => ({ bulletList: () => toggleList(schema, schema.nodes.bullet_list!, schema.nodes.list_item!) }),
  keys: (schema) => ({ 'Mod-Shift-8': toggleList(schema, schema.nodes.bullet_list!, schema.nodes.list_item!) }),
})

/**
 * Ordered list (`<ol>`, keeping its `start`): the command `orderedList`, Mod-Shift-7, and `1. ` as you type. Needs
 * `listItem`.
 * @see https://clarusjs.com/guide/editor-composer#blocks
 */
export const orderedList = defineExtension({
  name: 'orderedList',
  requires: ['listItem'],
  nodes: {
    ordered_list: {
      content: 'list_item+', group: 'block',
      attrs: { order: { default: 1, validate: (v: unknown) => { if (!Number.isInteger(v)) throw new RangeError('order must be a whole number') } } },
      parseDOM: [{ tag: 'ol', getAttrs: (el) => ({ order: Number.parseInt((el as HTMLElement).getAttribute('start') ?? '1', 10) || 1 }) }],
      render: (node: Node) => (node.attrs.order === 1 ? ['ol', 0] : ['ol', { start: String(node.attrs.order) }, 0]),
      markdown: (node, out) => items(node, out, (_, i) => `${node.attrs.order + i}. `),
    },
  },
  commands: (schema) => ({ orderedList: () => toggleList(schema, schema.nodes.ordered_list!, schema.nodes.list_item!) }),
  keys: (schema) => ({ 'Mod-Shift-7': toggleList(schema, schema.nodes.ordered_list!, schema.nodes.list_item!) }),
})

/**
 * Task list (`<ul data-type="task-list">`, items `<li data-checked>`): the commands `taskList` and `toggleTask` (the
 * item with the caret), Enter starting an unchecked item, Tab and Shift-Tab, and `[ ] ` (or `[] `) or `[x] ` as you type. The
 * checkbox is the item's `data-checked`: style it, or draw one with a node view.
 * @see https://clarusjs.com/guide/editor-composer#blocks
 */
export const taskList = defineExtension({
  name: 'taskList',
  nodes: {
    task_list: { content: 'task_item+', group: 'block', parseDOM: [{ tag: 'ul[data-type="task-list"]', priority: 60 }], render: () => ['ul', { 'data-type': 'task-list' }, 0], markdown: (node, out) => items(node, out, (item) => (item.attrs.checked ? '- [x] ' : '- [ ] ')) },
    task_item: {
      content: 'paragraph block*', defining: true, listItem: true,
      attrs: { checked: { default: false, validate: 'boolean' } },
      parseDOM: [{ tag: 'li', context: 'task_list/', priority: 60, getAttrs: (el) => ({ checked: (el as HTMLElement).getAttribute('data-checked') === 'true' }) }],
      render: (node: Node) => ['li', { 'data-checked': String(node.attrs.checked) }, 0],
    },
  },
  commands: (schema) => ({
    taskList: () => toggleList(schema, schema.nodes.task_list!, schema.nodes.task_item!),
    toggleTask: (): Command => (state, dispatch) => {
      const d = depthOf(state, schema.nodes.task_item)
      if (d < 0) return false
      const $from = state.selection.$from
      dispatch?.(state.tr.setNodeAttribute($from.before(d), 'checked', !$from.node(d).attrs.checked))
      return true
    },
  }),
  keys: itemKeys((schema) => schema.nodes.task_item, { checked: false }),
})

const lists = new Map<string, Extension[]>()
/**
 * A document editor's extensions: the composer's marks and link, strikethrough, headings, the lists, blockquote,
 * horizontal rule, image, code blocks, Markdown shortcuts and history. The same options give the same list, so the
 * server validates with exactly what the editor runs.
 * @example
 * const result = validate(body, richTextExtensions(), { format: 'json' })
 * @see https://clarusjs.com/guide/editor-composer#blocks
 */
export function richTextExtensions(options: { headingLevels?: number[]; placeholder?: string } = {}): Extension[] {
  const key = JSON.stringify([options.headingLevels ?? null, options.placeholder ?? null])
  let list = lists.get(key)
  if (!list) {
    list = [base, bold, italic, code, strike, link, heading({ levels: options.headingLevels }), blockquote, listItem, bulletList, orderedList, taskList, horizontalRule, image, codeBlock, markdownShortcuts, history, ...(options.placeholder ? [placeholder(options.placeholder)] : [])]
    lists.set(key, list)
  }
  return list
}
