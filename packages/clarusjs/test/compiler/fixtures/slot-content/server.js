import { escape as __cl_escape, island as __cl_island, attr as __cl_attrHtml, regionHtml as __cl_regionHtml, sync as __cl_sync, passed as __cl_passed, shipAttrs as __cl_shipAttrs, depth as __cl_depth } from 'clarusjs/runtime/server'
import { render as __cl_render_info$card } from '/src/components/info-card.tscl'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && ![].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <slot-content> has no <slot /> for the content passed to it" : "[clarusjs] <slot-content> has no slot \"" + __cl_k + '"');
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(__cl_props, ["data-cl-persist"]), ...__cl_opts?.marks };
  const __cl_cx = __cl_opts?.cx;
  const __cl_d = __cl_depth(__cl_opts, "slot-content");
  let email = ('')
  return __cl_island("slot-content", "/src/components/slot-content.tscl?import", { ...(__cl_opts?.class && { __cl_class: __cl_opts.class }), ...__cl_shipAttrs(__cl_attrs, "*") }, __cl_regionHtml(0, () => __cl_sync(__cl_render_info$card({ ...__cl_attrs, title: email ? 'Hi' : 'Sign in' }, { "default": (_, __cl_cx) => "\n  <input" + __cl_attrHtml("data-cl-path", ("")) + __cl_attrHtml("value", (email)) + " data-cl-a=\"0\" data-cl-e=\"0\">\n  <p>" + "<!--[1-->" + __cl_escape(email.length) + "<!--]-->" + " characters</p>\n  \n", "footer": (_, __cl_cx) => "\n    <small>" + "<!--[0-->" + __cl_escape(email) + "<!--]-->" + "</small>\n  " }, { cx: __cl_cx, d: __cl_d, class: "" + __cl_class, marks: { ...__cl_opts?.marks } }), "info-card", "slot-content")), { email }, __cl_opts?.attach, __cl_opts?.paths, __cl_props["data-cl-persist"]);
}
export { __cl_render as render }
