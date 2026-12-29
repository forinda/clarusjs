import { escape as __cl_escape, island as __cl_island, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, blockHtml as __cl_blockHtml, forHtml as __cl_forHtml, forRows as __cl_rows, forRow as __cl_row, passed as __cl_passed } from 'clarusjs/runtime/server'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && ![].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <blocks> has no <slot /> for the content passed to it" : "[clarusjs] <blocks> has no slot \"" + __cl_k + '"');
  const { title = 'Items' } = __cl_props;
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(__cl_props, ["title","data-cl-persist"]), ...__cl_opts?.marks };
  let items = ([{ id: 1, name: 'a' }])
  let open = (true)
  return __cl_island("blocks", "/src/components/blocks.tscl?import", { title, ...(__cl_opts?.class && { __cl_class: __cl_opts.class }) }, "<section" + __cl_passedHtml(__cl_attrs, ["style","class"]) + __cl_attrHtml("style", (__cl_attrs.style)) + __cl_attrHtml("class", ["cl-c-blocks-ae5nuj", (__cl_class)].join("")) + ">\n  <h2>" + "<!--[0-->" + __cl_escape(title) + "<!--]-->" + "</h2>\n  " + __cl_blockHtml(0, (open ? 0 : 1), [() => "\n    <ul>\n      " + __cl_forHtml(0, __cl_rows(items, "src/components/blocks.tscl:12:21: @for (item of items)"), __cl_row("src/components/blocks.tscl:12:21: @for (item of items)", (item, $index, __cl_list, $count = __cl_list.length, $odd = $index % 2 === 1) => "\n        <li" + __cl_attrHtml("class", ($odd ? 'odd' : '')) + " data-cl-a=\"0\">" + "<!--[1-->" + __cl_escape($index) + "<!--]-->" + ": " + "<!--[2-->" + __cl_escape(item.name) + "<!--]-->" + "</li>\n      "), () => "\n        <li>None</li>\n      ", __cl_row("src/components/blocks.tscl:12:21: @for (item of items)", (item, $index) => item.id)) + "\n    </ul>\n  ", () => "\n    <p>Closed</p>\n  "]) + "\n  <button type=\"button\" data-cl-e=\"0\">Toggle</button>\n</section>", { items, open }, __cl_opts?.attach, __cl_opts?.paths, __cl_props["data-cl-persist"]);
}
export { __cl_render as render }
