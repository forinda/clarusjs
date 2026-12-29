import { escape as __cl_escape, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, persistIds as __cl_persistIds, regionIds as __cl_regionIds, join as __cl_join, passed as __cl_passed, depth as __cl_depth } from 'clarusjs/runtime/server'
import { render as __cl_render_fieldRow } from './field-row.tscl'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && ![].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <use-id-kept> has no <slot /> for the content passed to it" : "[clarusjs] <use-id-kept> has no slot \"" + __cl_k + '"');
  if (__cl_opts?.attach) throw new Error("[clarusjs] <use-id-kept> only declares, so attach=\"" + __cl_opts.attach + '" does nothing');
  const { key } = __cl_props;
  const props = { key };
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(__cl_props, ["key"]), ...__cl_opts?.marks };
  const __cl_cx = __cl_opts?.cx;
  const __cl_d = __cl_depth(__cl_opts, "use-id-kept");
  
  return __cl_join(["<div", __cl_passedHtml(__cl_attrs, ["style","class"]), __cl_attrHtml("style", (__cl_attrs.style)), __cl_attrHtml("class", ["cl-c-use-id-kept-1aehed1", (__cl_class)].join("")), ">\n  <header>", __cl_render_fieldRow({  }, undefined, { cx: __cl_cx, d: __cl_d }), "</header>\n  <main data-cl-swap>", __cl_regionIds(() => __cl_join(["\n    <div data-cl-persist=\"player\">", __cl_persistIds("player", () => __cl_join([__cl_render_fieldRow({  }, undefined, { cx: __cl_cx, d: __cl_d })])), "</div>\n    <div", __cl_attrHtml("data-cl-persist", (props.key)), ">", __cl_persistIds(props.key, () => __cl_join([__cl_render_fieldRow({  }, undefined, { cx: __cl_cx, d: __cl_d })])), "</div>\n    ", __cl_persistIds("volume", () => __cl_render_fieldRow({ "data-cl-persist": "volume" }, undefined, { cx: __cl_cx, d: __cl_d })), "\n  "])), "</main>\n</div>"]);
}
export { __cl_render as render }
