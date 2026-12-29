import { escape as __cl_escape, island as __cl_island, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, blockHtml as __cl_blockHtml, forHtml as __cl_forHtml, forRows as __cl_rows, forRow as __cl_row, passed as __cl_passed } from 'clarusjs/runtime/server'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && ![].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <fragments> has no <slot /> for the content passed to it" : "[clarusjs] <fragments> has no slot \"" + __cl_k + '"');
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(__cl_props, ["data-cl-persist"]), ...__cl_opts?.marks };
  let open = (false)
  const items = (["a", "b"])
  return __cl_island("fragments", "/src/components/fragments.tscl?import", { ...(__cl_opts?.class && { __cl_class: __cl_opts.class }) }, "<div" + __cl_passedHtml(__cl_attrs, ["style","class"]) + __cl_attrHtml("style", (__cl_attrs.style)) + __cl_attrHtml("class", ["cl-c-fragments-d0xbdg", (__cl_class)].join("")) + ">\n  <button data-cl-e=\"0\">More</button>\n  " + __cl_blockHtml(0, (open ? 0 : -1), [() => "\n    <p>One</p><p>Two</p>\n  "]) + "\n  <dl>\n    " + __cl_forHtml(0, __cl_rows(items, "src/components/fragments.tscl:11:19: @for (item of items)"), __cl_row("src/components/fragments.tscl:11:19: @for (item of items)", (item, $index) => "\n      <dt>" + "<!--[0-->" + __cl_escape(item) + "<!--]-->" + "</dt><dd>" + "<!--[1-->" + __cl_escape(item.toUpperCase()) + "<!--]-->" + "</dd>\n    "), null, __cl_row("src/components/fragments.tscl:11:19: @for (item of items)", (item, $index) => item)) + "\n  </dl>\n</div>", { open, items }, __cl_opts?.attach, __cl_opts?.paths, __cl_props["data-cl-persist"]);
}
export { __cl_render as render }
