import { escape as __cl_escape, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, forRows as __cl_rows, forRow as __cl_row, slot as __cl_slot, join as __cl_join, passed as __cl_passed } from 'clarusjs/runtime/server'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && !["row","empty"].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <scoped-slots> has no <slot /> for the content passed to it" : "[clarusjs] <scoped-slots> has no slot \"" + __cl_k + '"');
  if (__cl_opts?.attach) throw new Error("[clarusjs] <scoped-slots> has no <script>, so attach=\"" + __cl_opts.attach + '" does nothing');
  const { rows } = __cl_props;
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(__cl_props, ["rows"]), ...__cl_opts?.marks };
  const __cl_cx = __cl_opts?.cx;
  return __cl_join(["<ul", __cl_passedHtml(__cl_attrs, ["style","class"]), __cl_attrHtml("style", (__cl_attrs.style)), __cl_attrHtml("class", ["cl-c-scoped-slots-vuixhd", (__cl_class)].join("")), ">\n  ", ((__cl_l) => __cl_l.length ? __cl_join(__cl_l.map(__cl_row("src/components/scoped-slots.tscl:6:14: @for (r of rows)", (r, $index) => __cl_join(["\n    <li>", __cl_slot(__cl_slots?.["row"], { item: r, index: $index }, () => __cl_escape(r.name), __cl_cx), "</li>\n  "])))) : (__cl_join(["\n    <li>", __cl_slot(__cl_slots?.["empty"], undefined, () => "Nothing here.", __cl_cx), "</li>\n  "])))(__cl_rows(rows, "src/components/scoped-slots.tscl:6:14: @for (r of rows)")), "\n</ul>"]);
}
export { __cl_render as render }
