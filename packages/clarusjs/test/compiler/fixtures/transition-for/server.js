import { escape as __cl_escape, island as __cl_island, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, forHtml as __cl_forHtml, forRows as __cl_rows, forRow as __cl_row, passed as __cl_passed } from 'clarusjs/runtime/server'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && ![].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <transition-for> has no <slot /> for the content passed to it" : "[clarusjs] <transition-for> has no slot \"" + __cl_k + '"');
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(__cl_props, ["data-cl-persist"]), ...__cl_opts?.marks };
  let items = ([{ id: 1, text: 'One' }, { id: 2, text: 'Two' }])
  let next = (3)
  function add() {
    items = [...items, { id: next, text: `Item ${next}` }]
    next++
  }
  return __cl_island("transition-for", "/src/components/transition-for.tscl?import", { ...(__cl_opts?.class && { __cl_class: __cl_opts.class }) }, "<section" + __cl_passedHtml(__cl_attrs, ["style","class"]) + __cl_attrHtml("style", (__cl_attrs.style)) + __cl_attrHtml("class", ["cl-c-transition-for-uckm2q", (__cl_class)].join("")) + ">\n  <ul>\n    " + __cl_forHtml(0, __cl_rows(items, "src/components/transition-for.tscl:13:21: @for (item of items)"), __cl_row("src/components/transition-for.tscl:13:21: @for (item of items)", (item, $index) => "\n        <li>\n          " + "<!--[0-->" + __cl_escape(item.text) + "<!--]-->" + "\n          <button type=\"button\" data-cl-e=\"0\">Remove</button>\n        </li>\n      "), () => "\n        <li>Nothing yet</li>\n      ", __cl_row("src/components/transition-for.tscl:13:21: @for (item of items)", (item, $index) => item.id)) + "\n  </ul>\n  <button type=\"button\" data-cl-e=\"1\">Add</button>\n</section>", { items, next }, __cl_opts?.attach, __cl_opts?.paths, __cl_props["data-cl-persist"]);
}
export { __cl_render as render }
