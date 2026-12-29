import { escape as __cl_escape, island as __cl_island, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, classValue as __cl_classValue, styleValue as __cl_styleValue, regionHtml as __cl_regionHtml, sync as __cl_sync, passed as __cl_passed, depth as __cl_depth } from 'clarusjs/runtime/server'
import { render as __cl_render_NiceCard } from './nice-card.tscl'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && ![].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <component-class-forms> has no <slot /> for the content passed to it" : "[clarusjs] <component-class-forms> has no slot \"" + __cl_k + '"');
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(__cl_props, ["data-cl-persist"]), ...__cl_opts?.marks };
  const __cl_cx = __cl_opts?.cx;
  const __cl_d = __cl_depth(__cl_opts, "component-class-forms");
  let on = (false)
  let tone = ('calm')
  return __cl_island("component-class-forms", "/src/components/component-class-forms.tscl?import", { ...(__cl_opts?.class && { __cl_class: __cl_opts.class }) }, "<div" + __cl_passedHtml(__cl_attrs, ["style","class"]) + __cl_attrHtml("style", (__cl_attrs.style)) + __cl_attrHtml("class", ["cl-c-component-class-forms-6lwmff", (__cl_class)].join("")) + ">\n  " + __cl_regionHtml(0, () => __cl_sync(__cl_render_NiceCard({ style: __cl_styleValue([{ "--w": (on ? '2px' : null) }]) }, { "default": (_, __cl_cx) => "bound" }, { cx: __cl_cx, d: __cl_d, class: __cl_classValue([["base ", (tone)].filter((__cl_v) => __cl_v !== false).join(''), { "on": (on) }]) }), "NiceCard", "component-class-forms")) + "\n  " + __cl_regionHtml(1, () => __cl_sync(__cl_render_NiceCard({  }, { "default": (_, __cl_cx) => "static" }, { cx: __cl_cx, d: __cl_d, class: "wide" }), "NiceCard", "component-class-forms")) + "\n  <button type=\"button\" data-cl-e=\"0\">toggle</button>\n</div>", { on, tone }, __cl_opts?.attach, __cl_opts?.paths, __cl_props["data-cl-persist"]);
}
export { __cl_render as render }
