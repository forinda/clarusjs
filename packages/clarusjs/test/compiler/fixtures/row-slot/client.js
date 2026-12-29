import { state, holes as __cl_holes, text as __cl_text, on as __cl_on, attr as __cl_attr, forBlock as __cl_for, contextAt as __cl_cxAt, batch as __cl_batch, escape as __cl_escape, attrHtml as __cl_attrHtml, forHtml as __cl_forHtml } from 'clarusjs/runtime'
import { loadFills as __cl_loadFills, rowSlot as __cl_rowSlot, rowSlotIn as __cl_rowSlotIn } from 'clarusjs/runtime'
export { __cl_loadFills as ready }

function __cl_attach(__cl_root, __cl_props = {}, __cl_state) {
  const __cl_class = __cl_props.__cl_class ? " " + __cl_props.__cl_class : "";
  const __cl_cx = __cl_props.__cl_cx;
  const __cl_own = __cl_cx;
  const people = state(__cl_props.people);
  const props = { get people() { return people.get() } };
  const query = state(__cl_state && "query" in __cl_state ? __cl_state.query : '')
  const added = state(__cl_state && "added" in __cl_state ? __cl_state.added : [])
  const add = () => {
    const name = query.get().trim()
    if (!name) return
    added.set([...added.get(), { id: `new-${added.get().length}`, name, role: 'New' }])
    query.set('')
  }

  __cl_attr(__cl_root, 0, "value", () => (query.get()));
  __cl_on(__cl_root, 0, "input", ($event) => { if (!$event.isComposing) { query.set($event.target.value) } });
  __cl_on(__cl_root, 0, "compositionend", ($event) => { query.set($event.target.value) });
  __cl_on(__cl_root, 1, "click", ($event) => { add() });
  __cl_for(__cl_root, 0, () => [...props.people, ...added.get()].filter((p) => p.name.toLowerCase().includes(query.get().toLowerCase())), (person, $index) => person.id, {
    html: (person, $index, __cl_list, __cl_at, __cl_cx = __cl_cxAt(__cl_at, __cl_root, __cl_own)) => "\n      <li>" + ("<!--[0-->" + __cl_rowSlot(__cl_root, "person", { person: person }, () => "•") + "<!--]-->") + "</li>\n    ",
    wire: (__cl_c1, person, $index) => {
      const __cl_h = __cl_holes(__cl_c1);
      __cl_rowSlotIn(__cl_h[0], () => ("<!--[0-->" + __cl_rowSlot(__cl_root, "person", { person: person.get() }, () => "•") + "<!--]-->"));
    },
  }, null);
  return (__cl_p) => __cl_batch(() => {
    people.set(__cl_p.people);
  });
}
export { __cl_attach as attach }
