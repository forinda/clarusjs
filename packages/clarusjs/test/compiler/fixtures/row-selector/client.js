import { is as __cl_is } from 'clarusjs/runtime'
import { state, holes as __cl_holes, text as __cl_text, on as __cl_on, attr as __cl_attr, forBlock as __cl_for, escape as __cl_escape, attrHtml as __cl_attrHtml, forHtml as __cl_forHtml, classValue as __cl_classValue } from 'clarusjs/runtime'

function __cl_attach(__cl_root, __cl_props = {}, __cl_state) {
  const __cl_class = __cl_props.__cl_class ? " " + __cl_props.__cl_class : "";
  const rows = state(__cl_state && "rows" in __cl_state ? __cl_state.rows : [{ id: 1, label: 'Ada' }, { id: 2, label: 'Grace' }])
  const selected = state(__cl_state && "selected" in __cl_state ? __cl_state.selected : 0)

  __cl_for(__cl_root, 0, () => rows.get(), (row, $index) => row.id, {
    html: (row, $index) => "\n      <tr" + __cl_attrHtml("aria-selected", (selected.get() === row.id)) + __cl_attrHtml("class", (__cl_classValue([{ "selected": (row.id === selected.get()) }]))) + " data-cl-a=\"0\">\n        <td data-cl-e=\"0\">" + "<!--[0-->" + __cl_escape(row.label) + "<!--]-->" + "</td>\n        <td>" + "<!--[1-->" + __cl_escape(row.id !== selected.get() ? 'pick' : 'picked') + "<!--]-->" + "</td>\n      </tr>\n    ",
    wire: (__cl_c1, row, $index) => {
      const __cl_h = __cl_holes(__cl_c1);
      __cl_text(__cl_h[0], () => row.get().label);
      __cl_text(__cl_h[1], () => !__cl_is(selected, row.get().id) ? 'pick' : 'picked');
      __cl_attr(__cl_c1, 0, "aria-selected", () => (__cl_is(selected, row.get().id)));
      __cl_attr(__cl_c1, 0, "class", () => (__cl_classValue([{ "selected": (__cl_is(selected, row.get().id)) }])));
      __cl_on(__cl_c1, 0, "click", ($event) => { selected.set(row.get().id) });
    },
    lazy: { on: ["click"], deps: () => { }, sel: [[selected, (row) => row.id]] },
  }, null);
}
export { __cl_attach as attach }
