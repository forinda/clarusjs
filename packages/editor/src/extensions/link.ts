// Links: an href checked by clarusjs's own URL check whenever it's parsed, set or rendered, so a javascript: URL never
// becomes a link, whether pasted, set by a command, or stored by something else.
import { attrValue, UNSAFE_URL } from 'clarusjs/runtime'
import type { Mark } from 'prosemirror-model'
import type { Command, EditorState } from 'prosemirror-state'
import { defineExtension } from '../core/extension.ts'

const safe = (href: unknown): href is string => typeof href === 'string' && href.trim() !== '' && attrValue('href', href, 'a') !== UNSAFE_URL

/**
 * The link at `pos` (inside it or at either end): its range and href, joining only neighbours with the same link
 * (#1232); at the boundary of two links, the one before. Null when there's none. What `unlink()` removes at a caret,
 * for a toolbar or link popover to read.
 */
export function linkRange(state: EditorState, pos: number): { from: number; to: number; href: string } | null {
  const type = state.schema.marks.link
  if (!type) return null
  const $pos = state.doc.resolve(pos)
  let at = pos - $pos.parentOffset
  let run: { from: number; to: number; mark: Mark } | null = null
  let found: { from: number; to: number; mark: Mark } | null = null
  $pos.parent.forEach((child) => {
    const end = at + child.nodeSize
    const mark = type.isInSet(child.marks)
    if (mark && run && run.to === at && run.mark.eq(mark)) run.to = end
    else run = mark ? { from: at, to: end, mark } : null
    // the first run reaching pos: a run that ends at pos wins over the next one starting there
    if (run && !found && run.from <= pos && pos <= run.to) found = run
    at = end
  })
  const f = found as { from: number; to: number; mark: Mark } | null
  return f && { from: f.from, to: f.to, href: f.mark.attrs.href as string }
}

/**
 * Links: the commands `link(href)` (refused for a URL that isn't safe, or an empty selection) and `unlink()`.
 * @example
 * editor.run('link', 'https://clarusjs.com')
 * @see https://clarusjs.com/guide/editor-composer#extensions
 */
export const link = defineExtension({
  name: 'link',
  marks: {
    link: {
      attrs: { href: {} },
      inclusive: false,
      parseDOM: [{ tag: 'a[href]', getAttrs: (el) => { const href = (el as HTMLElement).getAttribute('href'); return safe(href) ? { href } : false } }],
      render: (mark) => ['a', { href: attrValue('href', mark.attrs.href, 'a') as string, rel: 'noopener noreferrer nofollow' }, 0],
    },
  },
  commands: (schema) => ({
    link: (href: string): Command => (state, dispatch) => {
      const { from, to, empty } = state.selection
      if (empty || !safe(href)) return false
      dispatch?.(state.tr.addMark(from, to, schema.marks.link!.create({ href })))
      return true
    },
    unlink: (): Command => (state, dispatch) => {
      let { from, to } = state.selection
      const type = schema.marks.link!
      // just a caret: the whole link it's in (that link only, #1232)
      if (from === to) {
        const at = linkRange(state, from)
        if (at) ({ from, to } = at)
      }
      if (!state.doc.rangeHasMark(from, to, type)) return false
      dispatch?.(state.tr.removeMark(from, to, type))
      return true
    },
  }),
})
