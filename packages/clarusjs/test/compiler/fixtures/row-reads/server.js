import { escape as __cl_escape, island as __cl_island, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, classValue as __cl_classValue, blockHtml as __cl_blockHtml, forHtml as __cl_forHtml, passed as __cl_passed } from 'clarusjs/runtime/server'

export function render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (![].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <row-reads> has no <slot /> for the content passed to it" : "[clarusjs] <row-reads> has no slot \"" + __cl_k + '"');
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...__cl_passed(__cl_props, ["data-cl-persist"]), ...__cl_opts?.marks };
  let rows = ([{ id: 1, name: 'a', done: false }])
  return __cl_island("row-reads", "/src/components/row-reads.tscl?import", { ...(__cl_opts?.class && { __cl_class: __cl_opts.class }) }, "<ul" + __cl_passedHtml(__cl_attrs, ["style","class"]) + __cl_attrHtml("style", (__cl_attrs.style)) + __cl_attrHtml("class", ["cl-c-row-reads-1kddax3", (__cl_class)].join("")) + ">\n  " + __cl_forHtml(0, rows, (row, $index) => "\n    <li" + __cl_attrHtml("class", (__cl_classValue([{ "done": (row.done) }]))) + " data-cl-a=\"0\">\n      <input" + __cl_attrHtml("name", (($index) + "." + "name")) + __cl_attrHtml("data-cl-path", (($index) + "." + "name")) + __cl_attrHtml("value", (row.name)) + " data-cl-a=\"1\" data-cl-e=\"0\">\n      " + __cl_blockHtml(0, (row.done ? 0 : -1), [() => "\n        <span>" + "<!--[0-->" + __cl_escape(row.name) + "<!--]-->" + " is done</span>\n      "]) + "\n    </li>\n  ", null, (row, $index) => row.id) + "\n</ul>", { rows }, __cl_opts?.attach, __cl_opts?.paths, __cl_props["data-cl-persist"]);
}
