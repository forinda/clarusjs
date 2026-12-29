import { escape as __cl_escape, island as __cl_island, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, blockHtml as __cl_blockHtml, forHtml as __cl_forHtml, forRows as __cl_rows, forRow as __cl_row, passed as __cl_passed } from 'clarusjs/runtime/server'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && ![].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <template-types> has no <slot /> for the content passed to it" : "[clarusjs] <template-types> has no slot \"" + __cl_k + '"');
  const { user, items } = __cl_props;
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(__cl_props, ["user","items","data-cl-persist"]), ...__cl_opts?.marks };
  let text = ('')
  let picked = (null)
  async function save(item      )                { picked = item }
  const focus = (e            ) => e.relatedTarget
  return __cl_island("template-types", "/src/components/template-types.tscl?import", { user, items, ...(__cl_opts?.class && { __cl_class: __cl_opts.class }) }, "<div" + __cl_passedHtml(__cl_attrs, ["style","class"]) + __cl_attrHtml("style", (__cl_attrs.style)) + __cl_attrHtml("class", ["cl-c-template-types-1vkp6gb", (__cl_class)].join("")) + ">\n  <p>" + "<!--[0-->" + __cl_escape(user .name) + "<!--]-->" + " " + "<!--[1-->" + __cl_escape(text) + "<!--]-->" + "</p>\n  <input" + __cl_attrHtml("value", (text)) + " data-cl-a=\"0\" data-cl-e=\"0\">\n  " + __cl_blockHtml(0, (picked ? 0 : -1), [() => " <b>" + "<!--[2-->" + __cl_escape(picked .name) + "<!--]-->" + "</b> "]) + "\n  " + __cl_forHtml(0, __cl_rows(items, "src/components/template-types.tscl:13:17: @for (item of items)"), __cl_row("src/components/template-types.tscl:13:17: @for (item of items)", (item, $index) => "\n    " + __cl_blockHtml(1, (item.done ? 0 : -1), [() => "\n      <button data-cl-e=\"1\">" + "<!--[3-->" + __cl_escape((item.done           ) ? 'done' : item.name) + "<!--]-->" + "</button>\n    "]) + "\n  "), null, __cl_row("src/components/template-types.tscl:13:17: @for (item of items)", (item, $index) => item.name)) + "\n  <i>" + "<!--[4-->" + __cl_escape(text) + "<!--]-->" + "</i>\n</div>", { text, picked }, __cl_opts?.attach, __cl_opts?.paths, __cl_props["data-cl-persist"]);
}
export { __cl_render as render }
