import { escape as __cl_escape, island as __cl_island, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, styleValue as __cl_styleValue, styleWithout as __cl_styleWithout, slot as __cl_slot, join as __cl_join, passed as __cl_passed } from 'clarusjs/runtime/server'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && !["default"].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <passed-style-island> has no <slot /> for the content passed to it" : "[clarusjs] <passed-style-island> has no slot \"" + __cl_k + '"');
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(__cl_props, ["data-cl-persist"]), ...__cl_opts?.marks };
  const __cl_cx = __cl_opts?.cx;
  let tone = ('red')
  return __cl_island("passed-style-island", "/src/components/passed-style-island.tscl?import", { ...(__cl_opts?.class && { __cl_class: __cl_opts.class }) }, __cl_join(["<div", __cl_passedHtml(__cl_attrs, ["style","class"]), __cl_attrHtml("style", (__cl_styleValue(["margin: 0", __cl_styleWithout(__cl_attrs.style, ["color"]), { "color": (tone) }]))), __cl_attrHtml("class", ["cl-c-passed-style-island-1emvm79", (__cl_class)].join("")), " data-cl-a=\"0\" data-cl-e=\"0\">", __cl_join(["<!--[s-->", __cl_slot(__cl_slots?.["default"], undefined, () => "", __cl_cx), "<!--]s-->"]), "</div>"]), { tone }, __cl_opts?.attach, __cl_opts?.paths, __cl_props["data-cl-persist"]);
}
export { __cl_render as render }
