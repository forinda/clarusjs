// Compose mode for the collection parts (listbox; combobox inlines the same, to stay one file): instead of an options array, the user writes the rows,
// any markup marked data-part="option" with data-value (data-disabled, data-label for typeahead and the picked text,
// an optional data-part="option-description"), optionally inside data-part="listbox-group" wrappers with a
// data-part="listbox-group-label". The part reads them once and wires the existing elements (ids, role, ARIA, hidden
// while filtered out): it never re-renders them, so what's in them keeps its state and focus (#844).
// ponytail: compose mode stands in for row templates, which an island can't take yet (forinda/clarusjs#1263).

export type Row = { value: string; label: string; description?: string; disabled?: boolean }

const ROW = '[data-part="option"][data-value]'

/** The user's rows in `root`, as options. */
export function readRows(root: Element): Row[] {
  return [...root.querySelectorAll<HTMLElement>(ROW)].map((r) => {
    const description = r.querySelector('[data-part="option-description"]')?.textContent?.trim()
    const text = [...r.childNodes].filter((n) => !(n instanceof Element && n.matches('[data-part="option-description"]'))).map((n) => n.textContent).join('')
    return { value: r.dataset['value']!, label: r.dataset['label'] ?? text.replace(/\s+/g, ' ').trim(), ...(description ? { description } : {}), ...(r.hasAttribute('data-disabled') ? { disabled: true } : {}) }
  })
}

/** Writes the state onto the rows: id `${id}-${value}`, role, aria-selected/-disabled/-describedby, data-highlighted, hidden. */
export function syncRows(root: Element, id: string, s: { chosen: readonly string[]; active?: string; shown: string[] }): void {
  const shown = new Set(s.shown)
  for (const r of root.querySelectorAll<HTMLElement>(ROW)) {
    const v = r.dataset['value']!
    r.id = id + '-' + v
    r.setAttribute('role', 'option')
    r.setAttribute('aria-selected', s.chosen.includes(v) ? 'true' : 'false')
    r.toggleAttribute('data-highlighted', v === s.active)
    r.hidden = !shown.has(v)
    if (r.hasAttribute('data-disabled')) r.setAttribute('aria-disabled', 'true')
    const d = r.querySelector('[data-part="option-description"]')
    if (d) { d.id = r.id + '-description'; r.setAttribute('aria-describedby', d.id) }
  }
  root.querySelectorAll<HTMLElement>('[data-part="listbox-group"]').forEach((g, i) => {
    g.hidden = !g.querySelector(ROW + ':not([hidden])')
    const label = g.querySelector<HTMLElement>('[data-part="listbox-group-label"]')
    g.setAttribute('role', label ? 'group' : 'presentation')
    if (label) { label.id ||= id + '-group-' + i; g.setAttribute('aria-labelledby', label.id) }
  })
}

/** The row value a click landed on, if any. */
export const rowOf = (target: EventTarget | null) => (target instanceof Element ? target.closest<HTMLElement>(ROW)?.dataset['value'] : undefined)
