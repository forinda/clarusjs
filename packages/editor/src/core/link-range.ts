// The link at a position, apart from the link extension: the toolbar reads it without loading ProseMirror.
import type { Mark } from 'prosemirror-model'
import type { EditorState } from 'prosemirror-state'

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
