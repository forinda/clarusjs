import { escape as __cl_escape, island as __cl_island, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, slot as __cl_slot, join as __cl_join, passed as __cl_passed } from 'clarusjs/runtime/server'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && !["prefix","help"].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <slots-filled> has no <slot /> for the content passed to it" : "[clarusjs] <slots-filled> has no slot \"" + __cl_k + '"');
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(__cl_props, ["data-cl-persist"]), ...__cl_opts?.marks };
  const __cl_cx = __cl_opts?.cx;
  const $slots = { "prefix": !!__cl_slots?.["prefix"], "help": !!__cl_slots?.["help"] };
  let n = (0)
  return __cl_island("slots-filled", "/src/components/slots-filled.tscl?import", { ...(__cl_opts?.class && { __cl_class: __cl_opts.class }) }, "<div" + __cl_attrHtml("class", ["field cl-c-slots-filled-oxe0jl", (__cl_class)].join("")) + __cl_passedHtml(__cl_attrs, ["class","style"]) + __cl_attrHtml("style", (__cl_attrs.style)) + ">\n  " + ($slots.prefix ? ("\n    <span class=\"pre\">" + __cl_join(["<!--[s-->", __cl_slot(__cl_slots?.["prefix"], undefined, () => "", __cl_cx), "<!--]s-->"]) + "</span>\n  ") : "") + "\n  <button data-cl-e=\"0\">" + "<!--[0-->" + __cl_escape(n) + "<!--]-->" + "</button>\n  " + ($slots.help ? ("\n    <p class=\"help\">" + __cl_join(["<!--[s-->", __cl_slot(__cl_slots?.["help"], undefined, () => "", __cl_cx), "<!--]s-->"]) + "</p>\n  ") : ("\n    <p class=\"count\">" + "<!--[1-->" + __cl_escape(n * 2) + "<!--]-->" + "</p>\n  ")) + "\n</div>", { n, $slots }, __cl_opts?.attach, __cl_opts?.paths, __cl_props["data-cl-persist"]);
}
export { __cl_render as render }
