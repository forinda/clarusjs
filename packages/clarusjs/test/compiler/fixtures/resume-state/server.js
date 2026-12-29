import { escape as __cl_escape, island as __cl_island, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, passed as __cl_passed } from 'clarusjs/runtime/server'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && ![].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <resume-state> has no <slot /> for the content passed to it" : "[clarusjs] <resume-state> has no slot \"" + __cl_k + '"');
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(__cl_props, ["data-cl-persist"]), ...__cl_opts?.marks };
  let n = (0)
  let double = (() => n * 2)()
  n++
  let items = ([1])
  items = [...items, 2]
  let untouched = ('a')
  const add = () => n++
  double = (() => n * 2)()
  return __cl_island("resume-state", "/src/components/resume-state.tscl?import", { ...(__cl_opts?.class && { __cl_class: __cl_opts.class }) }, "<button" + __cl_passedHtml(__cl_attrs, ["style","class"]) + __cl_attrHtml("style", (__cl_attrs.style)) + __cl_attrHtml("class", ["cl-c-resume-state-14pda7o", (__cl_class)].join("")) + " data-cl-e=\"0\">" + "<!--[0-->" + __cl_escape(n) + "<!--]-->" + " " + "<!--[1-->" + __cl_escape(double) + "<!--]-->" + " " + "<!--[2-->" + __cl_escape(items.length) + "<!--]-->" + " " + "<!--[3-->" + __cl_escape(untouched) + "<!--]-->" + "</button>", { n, items, untouched }, __cl_opts?.attach, __cl_opts?.paths, __cl_props["data-cl-persist"]);
}
export { __cl_render as render }
