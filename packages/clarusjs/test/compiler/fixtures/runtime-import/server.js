import { escape as __cl_escape, island as __cl_island, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, passed as __cl_passed } from 'clarusjs/runtime/server'
import { state, derived              } from 'clarusjs/runtime'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && ![].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <runtime-import> has no <slot /> for the content passed to it" : "[clarusjs] <runtime-import> has no slot \"" + __cl_k + '"');
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(__cl_props, ["data-cl-persist"]), ...__cl_opts?.marks };
  // #1129: the script imports state() and derived() itself; the compiler doesn't import them a second time.
                                                                
  let count = (0)
  const double = (() => count * 2)()
  return __cl_island("runtime-import", "/src/components/runtime-import.tscl?import", { ...(__cl_opts?.class && { __cl_class: __cl_opts.class }) }, "<button" + __cl_passedHtml(__cl_attrs, ["style","class"]) + __cl_attrHtml("style", (__cl_attrs.style)) + __cl_attrHtml("class", ["cl-c-runtime-import-1dsejlf", (__cl_class)].join("")) + " data-cl-e=\"0\">" + "<!--[0-->" + __cl_escape(count) + "<!--]-->" + " × 2 = " + "<!--[1-->" + __cl_escape(double) + "<!--]-->" + "</button>", { count }, __cl_opts?.attach, __cl_opts?.paths, __cl_props["data-cl-persist"]);
}
export { __cl_render as render }
