import { escape as __cl_escape, island as __cl_island, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, passed as __cl_passed } from 'clarusjs/runtime/server'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && ![].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <destructure-assign> has no <slot /> for the content passed to it" : "[clarusjs] <destructure-assign> has no slot \"" + __cl_k + '"');
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(__cl_props, ["data-cl-persist"]), ...__cl_opts?.marks };
  let a = (1)
  let b = (2)
  let more = ([])
  function swap() { [a, b] = [b, a] }
  function load(p                           ) { ({ a, b = a } = p) }
  return __cl_island("destructure-assign", "/src/components/destructure-assign.tscl?import", { ...(__cl_opts?.class && { __cl_class: __cl_opts.class }) }, "<div" + __cl_passedHtml(__cl_attrs, ["style","class"]) + __cl_attrHtml("style", (__cl_attrs.style)) + __cl_attrHtml("class", ["cl-c-destructure-assign-nh6zd3", (__cl_class)].join("")) + ">\n  <button type=\"button\" data-cl-e=\"0\">" + "<!--[0-->" + __cl_escape(a) + "<!--]-->" + " " + "<!--[1-->" + __cl_escape(b) + "<!--]-->" + "</button>\n  <button type=\"button\" data-cl-e=\"1\">rest " + "<!--[2-->" + __cl_escape(more.length) + "<!--]-->" + "</button>\n  <button type=\"button\" data-cl-e=\"2\">load</button>\n</div>", { a, b, more }, __cl_opts?.attach, __cl_opts?.paths, __cl_props["data-cl-persist"]);
}
export { __cl_render as render }
