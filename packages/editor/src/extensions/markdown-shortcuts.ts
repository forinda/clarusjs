// Markdown as you type: **bold**, *italic* or _italic_, `code`, and ``` for a code block, each for the marks and
// nodes the editor has.
import { InputRule, textblockTypeInputRule, wrappingInputRule } from 'prosemirror-inputrules'
import type { MarkType, NodeType } from 'prosemirror-model'
import { TextSelection } from 'prosemirror-state'
import { findWrapping } from 'prosemirror-transform'
import { defineExtension } from '../core/extension.ts'

/** A rule that turns the matched text into its first group, marked with `type`. */
const markRule = (pattern: RegExp, type: MarkType) =>
  new InputRule(
    pattern,
    (state, match, start, end) => {
      // a mention or line break inside the match: leave it as typed (rebuilding it as text would lose them)
      let leaf = false
      state.doc.nodesBetween(start, end, (node) => { if (node.isInline && !node.isText) leaf = true })
      if (leaf) return null
      // the delimiters go and the mark goes on what's between, keeping marks already there (**a _b_ c**)
      const open = match[0].indexOf(match[1]!)
      const from = start + open
      const to = from + match[1]!.length
      return state.tr.delete(to, end).addMark(from, to, type.create()).delete(start, from).removeStoredMark(type)
    },
    { inCodeMark: false }, // inside inline code, ** and ` are code
  )

/** `---` (or `***`, `___`) as a paragraph's whole text: a horizontal rule, and a paragraph after it for the caret. */
const ruleRule = (hr: NodeType) =>
  new InputRule(/^(?:---|\*\*\*|___)$/, (state, _match, start, end) => {
    const $start = state.doc.resolve(start)
    // the whole line, nothing after the caret, in a top-level paragraph
    if ($start.parent.type !== state.schema.nodes.paragraph || $start.parent.content.size !== end - start || $start.depth !== 1) return null
    const before = $start.before()
    const tr = state.tr.replaceWith(before, $start.after(), [hr.create(), state.schema.nodes.paragraph!.create()])
    return tr.setSelection(TextSelection.create(tr.doc, before + 2))
  })

/** `[ ] ` (or `[] `) or `[x] ` at a line's start: a task list whose item is unchecked or checked. */
const taskRule = (list: NodeType, item: NodeType) =>
  new InputRule(/^\s*\[([ xX]?)\]\s$/, (state, match, start, end) => {
    const tr = state.tr.delete(start, end)
    const range = tr.doc.resolve(start).blockRange()
    const wrapping = range && findWrapping(range, list)
    if (!range || !wrapping) return null
    const checked = /x/i.test(match[1]!)
    return tr.wrap(range, wrapping.map((w) => (w.type === item ? { type: item, attrs: { checked } } : w)))
  })

/**
 * Markdown shortcuts while typing.
 * @see https://clarusjs.com/guide/editor-composer#extensions
 */
export const markdownShortcuts = defineExtension({
  name: 'markdownShortcuts',
  inputRules: (schema) => [
    schema.marks.strong && markRule(/\*\*([^*\s](?:[^*]*[^*\s])?)\*\*$/, schema.marks.strong),
    schema.marks.em && markRule(/(?<![*\w])\*([^*\s](?:[^*]*[^*\s])?)\*$/, schema.marks.em),
    schema.marks.em && markRule(/(?<![_\w])_([^_\s](?:[^_]*[^_\s])?)_$/, schema.marks.em),
    schema.marks.code && markRule(/`([^`]+)`$/, schema.marks.code),
    schema.nodes.code_block && textblockTypeInputRule(/^```$/, schema.nodes.code_block),
    // the blocks (#1143), when the editor has them
    schema.marks.strike && markRule(/~~([^~\s](?:[^~]*[^~\s])?)~~$/, schema.marks.strike),
    schema.nodes.heading && textblockTypeInputRule(
      new RegExp(`^(${(schema.nodes.heading.spec.levels as number[] ?? [1, 2, 3]).map((l) => '#'.repeat(l)).join('|')})\\s$`),
      schema.nodes.heading, (m) => ({ level: m[1]!.length })),
    schema.nodes.blockquote && wrappingInputRule(/^\s*>\s$/, schema.nodes.blockquote),
    schema.nodes.bullet_list && wrappingInputRule(/^\s*[-+*]\s$/, schema.nodes.bullet_list),
    schema.nodes.ordered_list && wrappingInputRule(/^(\d+)\.\s$/, schema.nodes.ordered_list, (m) => ({ order: +m[1]! }), (m, node) => node.childCount + node.attrs.order === +m[1]!),
    schema.nodes.task_list && schema.nodes.task_item && taskRule(schema.nodes.task_list, schema.nodes.task_item),
    schema.nodes.horizontal_rule && ruleRule(schema.nodes.horizontal_rule),
  ].filter((r): r is InputRule => !!r),
})
