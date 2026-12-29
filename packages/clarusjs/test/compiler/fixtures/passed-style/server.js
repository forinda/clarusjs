import { escape as __cl_escape, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, styleValue as __cl_styleValue, slot as __cl_slot, join as __cl_join, passed as __cl_passed } from 'clarusjs/runtime/server'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && !["default"].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <passed-style> has no <slot /> for the content passed to it" : "[clarusjs] <passed-style> has no slot \"" + __cl_k + '"');
  if (__cl_opts?.attach) throw new Error("[clarusjs] <passed-style> has no <script>, so attach=\"" + __cl_opts.attach + '" does nothing');
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(__cl_props, []), ...__cl_opts?.marks };
  const __cl_cx = __cl_opts?.cx;
  return __cl_join(["<div", __cl_attrHtml("class", ["panel cl-c-passed-style-sxi4vd", (__cl_class)].join("")), __cl_attrHtml("style", ["color: blue", (__cl_attrs.style == null ? "" : "; " + __cl_styleValue(__cl_attrs.style))].join("")), __cl_passedHtml(__cl_attrs, ["class","style"]), ">", __cl_slot(__cl_slots?.["default"], undefined, () => "", __cl_cx), "</div>"]);
}
export { __cl_render as render }
