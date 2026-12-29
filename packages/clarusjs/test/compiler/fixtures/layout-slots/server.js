import { escape as __cl_escape, join as __cl_join, passed as __cl_passed, depth as __cl_depth } from 'clarusjs/runtime/server'
import { render as __cl_render___cl_layout_1 } from '/src/pages/docs/+layout.tscl'
import { render as __cl_render___cl_layout_0 } from '/src/pages/+layout.tscl'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && ![].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <intro> has no <slot /> for the content passed to it" : "[clarusjs] <intro> has no slot \"" + __cl_k + '"');
  if (__cl_opts?.attach) throw new Error("[clarusjs] <intro> has no <script>, so attach=\"" + __cl_opts.attach + '" does nothing');
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...__cl_passed(__cl_props, []), ...__cl_opts?.marks };
  const __cl_cx = __cl_opts?.cx;
  const __cl_d = __cl_depth(__cl_opts, "intro");
  return __cl_join([__cl_render___cl_layout_0({ ...__cl_attrs, path: __cl_opts?.route?.path ?? '', params: __cl_opts?.route?.params ?? {} }, { "default": (_, __cl_cx) => __cl_join([__cl_render___cl_layout_1({ path: __cl_opts?.route?.path ?? '', params: __cl_opts?.route?.params ?? {} }, { "default": (_, __cl_cx) => "<h1>Intro</h1>", "crumbs": (_, __cl_cx) => "\n  <a href=\"/docs\">Docs</a>\n" }, { cx: __cl_cx, l: 1, d: __cl_d })]), "sidebar": (_, __cl_cx) => "\n  <nav>Docs menu</nav>\n" }, { cx: __cl_cx, l: 1, d: __cl_d, marks: { ...__cl_opts?.marks } })]);
}
export { __cl_render as render }
