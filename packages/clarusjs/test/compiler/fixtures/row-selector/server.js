import { escape as __cl_escape, island as __cl_island, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, classValue as __cl_classValue, forHtml as __cl_forHtml, forRows as __cl_rows, forRow as __cl_row, passed as __cl_passed } from 'clarusjs/runtime/server'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && ![].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <row-selector> has no <slot /> for the content passed to it" : "[clarusjs] <row-selector> has no slot \"" + __cl_k + '"');
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(__cl_props, ["data-cl-persist"]), ...__cl_opts?.marks };
  let rows = ([{ id: 1, label: 'Ada' }, { id: 2, label: 'Grace' }])
  let selected = (0)
  return __cl_island("row-selector", "/src/components/row-selector.tscl?import", { ...(__cl_opts?.class && { __cl_class: __cl_opts.class }) }, "<table" + __cl_passedHtml(__cl_attrs, ["style","class"]) + __cl_attrHtml("style", (__cl_attrs.style)) + __cl_attrHtml("class", ["cl-c-row-selector-emmd5j", (__cl_class)].join("")) + ">\n  <tbody>\n    " + __cl_forHtml(0, __cl_rows(rows, "src/components/row-selector.tscl:8:18: @for (row of rows)"), __cl_row("src/components/row-selector.tscl:8:18: @for (row of rows)", (row, $index) => "\n      <tr" + __cl_attrHtml("aria-selected", (selected === row.id)) + __cl_attrHtml("class", (__cl_classValue([{ "selected": (row.id === selected) }]))) + " data-cl-a=\"0\">\n        <td data-cl-e=\"0\">" + "<!--[0-->" + __cl_escape(row.label) + "<!--]-->" + "</td>\n        <td>" + "<!--[1-->" + __cl_escape(row.id !== selected ? 'pick' : 'picked') + "<!--]-->" + "</td>\n      </tr>\n    "), null, __cl_row("src/components/row-selector.tscl:8:18: @for (row of rows)", (row, $index) => row.id)) + "\n  </tbody>\n</table>", { rows, selected }, __cl_opts?.attach, __cl_opts?.paths, __cl_props["data-cl-persist"]);
}
export { __cl_render as render }
