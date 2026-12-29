import { escape as __cl_escape, island as __cl_island, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, blockHtml as __cl_blockHtml, passed as __cl_passed } from 'clarusjs/runtime/server'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && ![].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <property-only> has no <slot /> for the content passed to it" : "[clarusjs] <property-only> has no slot \"" + __cl_k + '"');
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(__cl_props, ["data-cl-persist"]), ...__cl_opts?.marks };
  let mixed = (true)
  let stream = (null)
  let live = (false)
  return __cl_island("property-only", "/src/components/property-only.tscl?import", { ...(__cl_opts?.class && { __cl_class: __cl_opts.class }) }, "<div" + __cl_passedHtml(__cl_attrs, ["style","class"]) + __cl_attrHtml("style", (__cl_attrs.style)) + __cl_attrHtml("class", ["cl-c-property-only-1ur1l19", (__cl_class)].join("")) + ">\n  <label><input type=\"checkbox\" name=\"all\"" + "" + __cl_attrHtml("title", (mixed ? 'Some' : 'All')) + " data-cl-a=\"0\"> All</label>\n  " + __cl_blockHtml(0, (live ? 0 : -1), [() => "\n    <video" + "" + " muted data-cl-a=\"1\"></video>\n  "]) + "\n  <button data-cl-e=\"0\">Toggle</button>\n</div>", { mixed, stream, live }, __cl_opts?.attach, __cl_opts?.paths, __cl_props["data-cl-persist"]);
}
export { __cl_render as render }
