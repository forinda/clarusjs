import { escape as __cl_escape, island as __cl_island, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, passed as __cl_passed } from 'clarusjs/runtime/server'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && ![].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <bind-modifiers> has no <slot /> for the content passed to it" : "[clarusjs] <bind-modifiers> has no slot \"" + __cl_k + '"');
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(__cl_props, ["data-cl-persist"]), ...__cl_opts?.marks };
  let name = ('')
  let age = (30)
  let bio = ('')
  return __cl_island("bind-modifiers", "/src/components/bind-modifiers.tscl?import", { ...(__cl_opts?.class && { __cl_class: __cl_opts.class }) }, "<form" + __cl_passedHtml(__cl_attrs, ["style","class"]) + __cl_attrHtml("style", (__cl_attrs.style)) + __cl_attrHtml("class", ["cl-c-bind-modifiers-x36fop", (__cl_class)].join("")) + ">\n  <input name=\"name\" placeholder=\"Ada Lovelace\"" + __cl_attrHtml("data-cl-path", ("")) + __cl_attrHtml("value", (name)) + " data-cl-a=\"0\" data-cl-e=\"0\">\n  <input name=\"age\" inputmode=\"numeric\" placeholder=\"30\"" + __cl_attrHtml("data-cl-path", ("")) + __cl_attrHtml("value", (age)) + " data-cl-a=\"1\" data-cl-e=\"1\">\n  <textarea name=\"bio\" placeholder=\"A line about you\"" + __cl_attrHtml("data-cl-path", ("")) + "" + " data-cl-a=\"2\" data-cl-e=\"2\">\n" + __cl_escape(bio) + "</textarea>\n  <output>" + "<!--[0-->" + __cl_escape(name) + "<!--]-->" + " (" + "<!--[1-->" + __cl_escape(age) + "<!--]-->" + "): " + "<!--[2-->" + __cl_escape(bio) + "<!--]-->" + "</output>\n</form>", { name, age, bio }, __cl_opts?.attach, __cl_opts?.paths, __cl_props["data-cl-persist"]);
}
export { __cl_render as render }
