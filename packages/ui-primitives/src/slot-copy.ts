// An island's slot can't sit in a loop or an @if, nor have content of its own (forinda/clarusjs#1263). slotCopy puts a
// slot's content where it's needed: the part renders the slot once in <template data-slot="name"> (outside any loop),
// and [use]="slotCopy('name')" on each element that shows it copies the content in. Empty, the element keeps its own
// (or stays empty, and CSS draws the default on its data-part).
// ponytail: remove with #1263 (slots with data in @for, fallback content).

/** [use] for an element showing slot `name`: copies the slot's content from the part's <template data-slot>. */
export const slotCopy = (name: string) => (el: HTMLElement): void => {
  const root = el.closest('cl-island') ?? document
  const t = root.querySelector<HTMLTemplateElement>(`template[data-slot="${name}"]`)
  if (t?.content.children.length) el.replaceChildren(...[...t.content.childNodes].filter((n) => n.nodeType !== 8).map((n) => n.cloneNode(true)))
}
