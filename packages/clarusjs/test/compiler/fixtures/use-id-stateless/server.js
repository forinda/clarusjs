import { escape as __cl_escape, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, passed as __cl_passed } from 'clarusjs/runtime/server'
import { useId } from 'clarusjs/runtime'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && ![].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <use-id-stateless> has no <slot /> for the content passed to it" : "[clarusjs] <use-id-stateless> has no slot \"" + __cl_k + '"');
  if (__cl_opts?.attach) throw new Error("[clarusjs] <use-id-stateless> only declares, so attach=\"" + __cl_opts.attach + '" does nothing');
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(__cl_props, []), ...__cl_opts?.marks };
  const id = useId()
  return "<p" + __cl_passedHtml(__cl_attrs, ["style","class"]) + __cl_attrHtml("style", (__cl_attrs.style)) + __cl_attrHtml("class", ["cl-c-use-id-stateless-utogif", (__cl_class)].join("")) + ">\n  <label" + __cl_attrHtml("for", (id)) + ">Name</label>\n  <input" + __cl_attrHtml("id", (id)) + __cl_attrHtml("aria-describedby", (id + '-hint')) + ">\n  <small" + __cl_attrHtml("id", (id + '-hint')) + ">As on your passport.</small>\n</p>";
}
export { __cl_render as render }
