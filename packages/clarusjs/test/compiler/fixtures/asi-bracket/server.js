import { escape as __cl_escape, island as __cl_island, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, passed as __cl_passed } from 'clarusjs/runtime/server'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && ![].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <asi-bracket> has no <slot /> for the content passed to it" : "[clarusjs] <asi-bracket> has no slot \"" + __cl_k + '"');
  const { step = 1 } = __cl_props;
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(__cl_props, ["step","data-cl-persist"]), ...__cl_opts?.marks };
  ['a', 'b'].forEach((x) => console.debug(x))
                                                    
  let count = (0)
  return __cl_island("asi-bracket", "/src/components/asi-bracket.tscl?import", { step, ...(__cl_opts?.class && { __cl_class: __cl_opts.class }) }, "<!-- #844: the script's first line starts with [: the generated line before it ends with ; -->\n<button" + __cl_passedHtml(__cl_attrs, ["style","class"]) + __cl_attrHtml("style", (__cl_attrs.style)) + __cl_attrHtml("class", ["cl-c-asi-bracket-hfibv5", (__cl_class)].join("")) + " data-cl-e=\"0\">" + "<!--[0-->" + __cl_escape(count) + "<!--]-->" + "</button>", { count }, __cl_opts?.attach, __cl_opts?.paths, __cl_props["data-cl-persist"]);
}
export { __cl_render as render }
