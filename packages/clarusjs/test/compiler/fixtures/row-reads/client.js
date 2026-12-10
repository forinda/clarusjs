import { state, holes as __cl_holes, text as __cl_text, on as __cl_on, attr as __cl_attr, block as __cl_block, forBlock as __cl_for, escape as __cl_escape, attrHtml as __cl_attrHtml, blockHtml as __cl_blockHtml, forHtml as __cl_forHtml, classValue as __cl_classValue } from 'clarusjs/runtime'

export function attach(__cl_root, __cl_props = {}, __cl_state) {
  const __cl_class = __cl_props.__cl_class ? " " + __cl_props.__cl_class : "";
  const rows = state(__cl_state && "rows" in __cl_state ? __cl_state.rows : [{ id: 1, name: 'a', done: false }])

  __cl_for(__cl_root, 0, () => rows.get(), (row, $index) => row.id, {
    html: (row, $index) => "\n    <li" + __cl_attrHtml("class", (__cl_classValue([{ "done": (row.done) }]))) + " data-cl-a=\"0\">\n      <input" + __cl_attrHtml("data-cl-path", (($index) + "." + "name")) + __cl_attrHtml("value", (row.name)) + " data-cl-a=\"1\" data-cl-e=\"0\">\n      " + __cl_blockHtml(0, (row.done ? 0 : -1), [() => "\n        <span>" + "<!--[0-->" + __cl_escape(row.name) + "<!--]-->" + " is done</span>\n      "]) + "\n    </li>\n  ",
    wire: (__cl_c1, row, $index) => {
      __cl_attr(__cl_c1, 0, "class", () => (__cl_classValue([{ "done": (row.get().done) }])));
      __cl_attr(__cl_c1, 1, "data-cl-path", () => (($index.get()) + "." + "name"));
      __cl_attr(__cl_c1, 1, "value", () => (row.get().name));
      __cl_on(__cl_c1, 0, "input", ($event) => { if (!$event.isComposing) { rows.set(Array.isArray(rows.get()) ? rows.get().map((__cl_x, __cl_i) => __cl_i === ($index.get()) ? { ...rows.get()[$index.get()], name: $event.target.value } : __cl_x) : { ...rows.get(), [$index.get()]: { ...rows.get()[$index.get()], name: $event.target.value } }) } });
      __cl_on(__cl_c1, 0, "compositionend", ($event) => { rows.set(Array.isArray(rows.get()) ? rows.get().map((__cl_x, __cl_i) => __cl_i === ($index.get()) ? { ...rows.get()[$index.get()], name: $event.target.value } : __cl_x) : { ...rows.get(), [$index.get()]: { ...rows.get()[$index.get()], name: $event.target.value } }) });
      __cl_block(__cl_c1, 0, () => (row.get().done ? 0 : -1), [
    { html: () => "\n        <span>" + "<!--[0-->" + __cl_escape(row.get().name) + "<!--]-->" + " is done</span>\n      ", wire: () => {
      const __cl_h = __cl_holes(__cl_c1);
      __cl_text(__cl_h[0], () => row.get().name);
    } },
  ]);
    },
  }, null);
}
