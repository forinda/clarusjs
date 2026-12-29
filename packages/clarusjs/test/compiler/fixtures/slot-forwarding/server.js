import { escape as __cl_escape, slot as __cl_slot, join as __cl_join, passed as __cl_passed, depth as __cl_depth } from 'clarusjs/runtime/server'
import { render as __cl_render_data$table } from '/src/components/data-table.tscl'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && !["cell","caption"].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <slot-forwarding> has no <slot /> for the content passed to it" : "[clarusjs] <slot-forwarding> has no slot \"" + __cl_k + '"');
  if (__cl_opts?.attach) throw new Error("[clarusjs] <slot-forwarding> only declares, so attach=\"" + __cl_opts.attach + '" does nothing');
  const { rows } = __cl_props;
  const props = { rows };
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(__cl_props, ["rows"]), ...__cl_opts?.marks };
  const __cl_cx = __cl_opts?.cx;
  const __cl_d = __cl_depth(__cl_opts, "slot-forwarding");
  
  return __cl_join([__cl_render_data$table({ ...__cl_attrs, rows: props.rows }, { "cell": __cl_slots?.["cell"] != null ? ({ row }, __cl_cx) => __cl_join([__cl_slot(__cl_slots?.["cell"], { row: row }, () => "", __cl_cx)]) : undefined, "caption": __cl_slots?.["caption"] != null ? (_, __cl_cx) => __cl_join([__cl_slot(__cl_slots?.["caption"], undefined, () => "", __cl_cx)]) : (_, __cl_cx) => "People" }, { cx: __cl_cx, d: __cl_d, class: "" + __cl_class, marks: { ...__cl_opts?.marks } })]);
}
export { __cl_render as render }
