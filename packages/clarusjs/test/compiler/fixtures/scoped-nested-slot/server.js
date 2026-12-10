import { escape as __cl_escape, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, join as __cl_join, passed as __cl_passed, depth as __cl_depth } from 'clarusjs/runtime/server'
import { render as __cl_render_info$card } from '/src/components/info-card.tscl'

export function render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (![].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <scoped-nested-slot> has no <slot /> for the content passed to it" : "[clarusjs] <scoped-nested-slot> has no slot \"" + __cl_k + '"');
  if (__cl_opts?.attach) throw new Error("[clarusjs] <scoped-nested-slot> has no <script>, so attach=\"" + __cl_opts.attach + '" does nothing');
  const { items = [] } = __cl_props;
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...__cl_passed(__cl_props, ["items"]), ...__cl_opts?.marks };
  const __cl_cx = __cl_opts?.cx;
  const __cl_d = __cl_depth(__cl_opts, "scoped-nested-slot");
  return __cl_join(["<div", __cl_attrHtml("class", ["list cl-c-scoped-nested-slot-18nwcu4", (__cl_class)].join("")), __cl_passedHtml(__cl_attrs, ["class","style"]), __cl_attrHtml("style", (__cl_attrs.style)), ">\n  ", __cl_render_info$card({  }, { "default": (_, __cl_cx) => "<p class=\"item cl-c-scoped-nested-slot-18nwcu4\">first</p>" }, { cx: __cl_cx, d: __cl_d }), "\n  ", (items.length ? (__cl_join(["\n    <section>", __cl_render_info$card({  }, { "default": (_, __cl_cx) => "<p class=\"item cl-c-scoped-nested-slot-18nwcu4\">" + __cl_escape(items[0]) + "</p>" }, { cx: __cl_cx, d: __cl_d }), "</section>\n  "])) : ""), "\n  ", ((__cl_l) => __cl_l.length ? __cl_join(__cl_l.map((item, $index) => __cl_join(["\n    ", __cl_render_info$card({  }, { "default": (_, __cl_cx) => "<p class=\"item cl-c-scoped-nested-slot-18nwcu4\">" + __cl_escape(item) + "</p>" }, { cx: __cl_cx, d: __cl_d }), "\n  "]))) : "")([...(items ?? [])]), "\n</div>"]);
}
