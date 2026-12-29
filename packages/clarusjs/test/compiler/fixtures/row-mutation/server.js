import { escape as __cl_escape, island as __cl_island, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, forHtml as __cl_forHtml, forRows as __cl_rows, forRow as __cl_row, passed as __cl_passed } from 'clarusjs/runtime/server'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && ![].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <row-mutation> has no <slot /> for the content passed to it" : "[clarusjs] <row-mutation> has no slot \"" + __cl_k + '"');
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(__cl_props, ["data-cl-persist"]), ...__cl_opts?.marks };
  let todos = ([{ id: 1, done: false, tags: []             }])
  return __cl_island("row-mutation", "/src/components/row-mutation.tscl?import", { ...(__cl_opts?.class && { __cl_class: __cl_opts.class }) }, "<ul" + __cl_passedHtml(__cl_attrs, ["style","class"]) + __cl_attrHtml("style", (__cl_attrs.style)) + __cl_attrHtml("class", ["cl-c-row-mutation-1mu9kjt", (__cl_class)].join("")) + ">\n  " + __cl_forHtml(0, __cl_rows(todos, "src/components/row-mutation.tscl:6:14: @for (t of todos)"), __cl_row("src/components/row-mutation.tscl:6:14: @for (t of todos)", (t, $index) => "\n    <li><button type=\"button\" data-cl-e=\"0\">" + "<!--[0-->" + __cl_escape(t.done) + "<!--]-->" + "</button></li>\n  "), null, __cl_row("src/components/row-mutation.tscl:6:14: @for (t of todos)", (t, $index) => t.id)) + "\n</ul>", { todos }, __cl_opts?.attach, __cl_opts?.paths, __cl_props["data-cl-persist"]);
}
export { __cl_render as render }
