import { state, on as __cl_on, region as __cl_region, untrack as __cl_untrack, escape as __cl_escape, attrHtml as __cl_attrHtml, regionHtml as __cl_regionHtml, classValue as __cl_classValue, styleValue as __cl_styleValue } from 'clarusjs/runtime'
import { render as __cl_render_NiceCard } from './nice-card.tscl?render'

function __cl_attach(__cl_root, __cl_props = {}, __cl_state) {
  const __cl_class = __cl_props.__cl_class ? " " + __cl_props.__cl_class : "";
  const __cl_cx = __cl_props.__cl_cx;
  const on = state(__cl_state && "on" in __cl_state ? __cl_state.on : false)
  const tone = state(__cl_state && "tone" in __cl_state ? __cl_state.tone : 'calm')

  __cl_on(__cl_root, 0, "click", ($event) => { on.set(!on.get()) });
  __cl_region(__cl_root, 0, (__cl_cx) => __cl_render_NiceCard({ style: __cl_styleValue([{ "--w": (on.get() ? '2px' : null) }]) }, { "default": (_, __cl_cx) => __cl_untrack(() => "bound") }, { cx: __cl_cx, class: __cl_classValue([["base ", (tone.get())].filter((__cl_v) => __cl_v !== false).join(''), { "on": (on.get()) }]) }), () => {}, __cl_cx);
  __cl_region(__cl_root, 1, (__cl_cx) => __cl_render_NiceCard({  }, { "default": (_, __cl_cx) => __cl_untrack(() => "static") }, { cx: __cl_cx, class: "wide" }), () => {}, __cl_cx);
}
export { __cl_attach as attach }
