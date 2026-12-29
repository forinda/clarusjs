import { escape as __cl_escape, island as __cl_island, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, classValue as __cl_classValue, passed as __cl_passed } from 'clarusjs/runtime/server'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && ![].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <class-forms> has no <slot /> for the content passed to it" : "[clarusjs] <class-forms> has no slot \"" + __cl_k + '"');
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(__cl_props, ["data-cl-persist"]), ...__cl_opts?.marks };
  let open = (false)
  let size = ('big')
  return __cl_island("class-forms", "/src/components/class-forms.tscl?import", { ...(__cl_opts?.class && { __cl_class: __cl_opts.class }) }, "<div" + __cl_passedHtml(__cl_attrs, ["style","class"]) + __cl_attrHtml("style", (__cl_attrs.style)) + __cl_attrHtml("class", ["cl-c-class-forms-1jlvrdp", (__cl_class)].join("")) + ">\n<button type=\"button\"" + __cl_attrHtml("class", (__cl_classValue(["tab", { "open": (open) }]))) + " data-cl-a=\"0\" data-cl-e=\"0\">Toggle</button>\n<p" + __cl_attrHtml("class", ({ shown: open, [size]: true })) + " data-cl-a=\"1\">Object</p>\n<p" + __cl_attrHtml("class", (['card', open && 'card-open'])) + " data-cl-a=\"2\">Array</p>\n<p class=\"note\">Untouched</p>\n</div>", { open, size }, __cl_opts?.attach, __cl_opts?.paths, __cl_props["data-cl-persist"]);
}
export { __cl_render as render }
