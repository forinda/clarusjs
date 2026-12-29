import { escape as __cl_escape, island as __cl_island, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, passed as __cl_passed } from 'clarusjs/runtime/server'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && ![].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <plain-let-update> has no <slot /> for the content passed to it" : "[clarusjs] <plain-let-update> has no slot \"" + __cl_k + '"');
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(__cl_props, ["data-cl-persist"]), ...__cl_opts?.marks };
  let count = 0
  function inc() {
    count++
  }
  return __cl_island("plain-let-update", "/src/components/plain-let-update.tscl?import", { ...(__cl_opts?.class && { __cl_class: __cl_opts.class }) }, "<div" + __cl_passedHtml(__cl_attrs, ["style","class"]) + __cl_attrHtml("style", (__cl_attrs.style)) + __cl_attrHtml("class", ["cl-c-plain-let-update-k553lb", (__cl_class)].join("")) + ">\n  <p>" + "<!--[0-->" + __cl_escape(count) + "<!--]-->" + "</p>\n  <button type=\"button\" data-cl-e=\"0\">Add</button>\n</div>", undefined, __cl_opts?.attach, __cl_opts?.paths, __cl_props["data-cl-persist"]);
}
export { __cl_render as render }
