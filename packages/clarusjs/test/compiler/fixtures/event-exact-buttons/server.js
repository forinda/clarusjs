import { escape as __cl_escape, island as __cl_island, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, passed as __cl_passed } from 'clarusjs/runtime/server'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && ![].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <event-exact-buttons> has no <slot /> for the content passed to it" : "[clarusjs] <event-exact-buttons> has no slot \"" + __cl_k + '"');
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(__cl_props, ["data-cl-persist"]), ...__cl_opts?.marks };
  let log = ('')
  return __cl_island("event-exact-buttons", "/src/components/event-exact-buttons.tscl?import", { ...(__cl_opts?.class && { __cl_class: __cl_opts.class }) }, "<div" + __cl_passedHtml(__cl_attrs, ["style","class"]) + __cl_attrHtml("style", (__cl_attrs.style)) + __cl_attrHtml("class", ["cl-c-event-exact-buttons-mkd7el", (__cl_class)].join("")) + ">\n  <input placeholder=\"Search\" data-cl-e=\"0\">\n  <a href=\"/doc\" data-cl-e=\"1\">doc</a>\n  <output>" + "<!--[0-->" + __cl_escape(log) + "<!--]-->" + "</output>\n</div>", { log }, __cl_opts?.attach, __cl_opts?.paths, __cl_props["data-cl-persist"]);
}
export { __cl_render as render }
