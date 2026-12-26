import { is as __cl_is } from 'clarusjs/runtime'
import { state, holes as __cl_holes, text as __cl_text, on as __cl_on, attr as __cl_attr, forBlock as __cl_for, escape as __cl_escape, attrHtml as __cl_attrHtml, forHtml as __cl_forHtml, classValue as __cl_classValue } from 'clarusjs/runtime'

function __cl_attach(__cl_root, __cl_props = {}, __cl_state) {
  const __cl_class = __cl_props.__cl_class ? " " + __cl_props.__cl_class : "";
  const rows = state(__cl_state && "rows" in __cl_state ? __cl_state.rows : [{ id: 1, label: 'Ada' }, { id: 2, label: 'Grace' }])
  const selected = state(__cl_state && "selected" in __cl_state ? __cl_state.selected : 0)
  const suffix = state(__cl_state && "suffix" in __cl_state ? __cl_state.suffix : '')
  function shout(label        ) { return label.toUpperCase() + suffix.get() }

  __cl_for(__cl_root, 0, () => rows.get(), (row, $index) => row.id, {
    html: (row, $index) => "\n    <li" + __cl_attrHtml("class", (__cl_classValue([{ "on": (row.id === selected.get()) }]))) + " data-cl-a=\"0\" data-cl-e=\"0\">" + "<!--[0-->" + __cl_escape(row.label + suffix.get()) + "<!--]-->" + "</li>\n  ",
    wire: (__cl_c1, row, $index) => {
      const __cl_h = __cl_holes(__cl_c1);
      __cl_text(__cl_h[0], () => row.get().label + suffix.get());
      __cl_attr(__cl_c1, 0, "class", () => (__cl_classValue([{ "on": (__cl_is(selected, row.get().id)) }])));
      __cl_on(__cl_c1, 0, "click", ($event) => { selected.set(row.get().id) });
    },
    lazy: { on: ["click"], deps: () => { suffix.get(); }, sel: [[selected, (row) => row.id]] },
  }, null);
  __cl_for(__cl_root, 1, () => rows.get(), (row, $index) => row.id, {
    html: (row, $index) => "\n    <li>" + "<!--[1-->" + __cl_escape(shout(row.label)) + "<!--]-->" + "</li>\n  ",
    wire: (__cl_c1, row, $index) => {
      const __cl_h = __cl_holes(__cl_c1);
      __cl_text(__cl_h[1], () => shout(row.get().label));
    },
  }, null);
}
export { __cl_attach as attach }
