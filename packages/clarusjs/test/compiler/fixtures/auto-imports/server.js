import { escape as __cl_escape, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, join as __cl_join, passed as __cl_passed, depth as __cl_depth } from 'clarusjs/runtime/server'
import { render as __cl_render_text$field } from '/src/components/forms/text-field.tscl'
import { render as __cl_render_forms$text$field } from '/src/components/forms/text-field.tscl'
import { render as __cl_render_like$button } from '/src/components/like-button.tscl'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && ![].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <auto-imports> has no <slot /> for the content passed to it" : "[clarusjs] <auto-imports> has no slot \"" + __cl_k + '"');
  if (__cl_opts?.attach) throw new Error("[clarusjs] <auto-imports> has no <script>, so attach=\"" + __cl_opts.attach + '" does nothing');
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(__cl_props, []), ...__cl_opts?.marks };
  const __cl_cx = __cl_opts?.cx;
  const __cl_d = __cl_depth(__cl_opts, "auto-imports");
  return __cl_join(["<form", __cl_passedHtml(__cl_attrs, ["style","class"]), __cl_attrHtml("style", (__cl_attrs.style)), __cl_attrHtml("class", ["cl-c-auto-imports-1rvuax9", (__cl_class)].join("")), ">\n  ", __cl_render_text$field({ label: 'Name' }, { "default": (_, __cl_cx) => "<input name=\"name\">" }, { cx: __cl_cx, d: __cl_d }), "\n  ", __cl_render_forms$text$field({ label: 'Email' }, { "default": (_, __cl_cx) => "<input name=\"email\">" }, { cx: __cl_cx, d: __cl_d }), "\n  ", __cl_render_like$button({  }, undefined, { cx: __cl_cx, d: __cl_d }), "\n  <my-widget></my-widget>\n</form>"]);
}
export { __cl_render as render }
