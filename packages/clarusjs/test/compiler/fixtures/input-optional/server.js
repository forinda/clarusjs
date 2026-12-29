import { escape as __cl_escape, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, passed as __cl_passed } from 'clarusjs/runtime/server'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && ![].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <input-optional> has no <slot /> for the content passed to it" : "[clarusjs] <input-optional> has no slot \"" + __cl_k + '"');
  if (__cl_opts?.attach) throw new Error("[clarusjs] <input-optional> has no <script>, so attach=\"" + __cl_opts.attach + '" does nothing');
  const { label, count } = __cl_props;
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(__cl_props, ["label","count"]), ...__cl_opts?.marks };
  return "<p" + __cl_passedHtml(__cl_attrs, ["style","class"]) + __cl_attrHtml("style", (__cl_attrs.style)) + __cl_attrHtml("class", ["cl-c-input-optional-1q2w4ho", (__cl_class)].join("")) + ">" + __cl_escape(label) + ": " + __cl_escape(count ?? "none") + "</p>";
}
export { __cl_render as render }
