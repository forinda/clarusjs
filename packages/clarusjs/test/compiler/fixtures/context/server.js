import { escape as __cl_escape, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, slot as __cl_slot, join as __cl_join, passed as __cl_passed, depth as __cl_depth } from 'clarusjs/runtime/server'
import { render as __cl_render_badge } from './badge.tscl'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && !["default"].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <context> has no <slot /> for the content passed to it" : "[clarusjs] <context> has no slot \"" + __cl_k + '"');
  if (__cl_opts?.attach) throw new Error("[clarusjs] <context> has no <script>, so attach=\"" + __cl_opts.attach + '" does nothing');
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(__cl_props, []), ...__cl_opts?.marks };
  const __cl_cx = __cl_opts?.cx;
  const theme = __cl_cx && {}.hasOwnProperty.call(__cl_cx, "theme") ? __cl_cx.theme : ({ tone: 'light' });
  const group = __cl_cx && {}.hasOwnProperty.call(__cl_cx, "group") ? __cl_cx.group : (() => { throw new Error("[clarusjs] <context> reads context \"group\", which no component around it provides") })();
  const __cl_d = __cl_depth(__cl_opts, "context");
  return __cl_join(["<section", __cl_attrHtml("id", (("id" in __cl_attrs ? __cl_attrs["id"] : (group.id)))), __cl_attrHtml("data-tone", (("data-tone" in __cl_attrs ? __cl_attrs["data-tone"] : (theme.tone)))), __cl_passedHtml(__cl_attrs, ["id","data-tone","style","class"]), __cl_attrHtml("style", (__cl_attrs.style)), __cl_attrHtml("class", ["cl-c-context-datkwm", (__cl_class)].join("")), ">\n  ", __cl_render_badge({ label: "new" }, undefined, { cx: __cl_cx, d: __cl_d }), "\n  ", __cl_slot(__cl_slots?.["default"], undefined, () => "", __cl_cx), "\n</section>"]);
}
export { __cl_render as render }
