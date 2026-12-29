import { escape as __cl_escape, island as __cl_island, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, passed as __cl_passed } from 'clarusjs/runtime/server'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && ![].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <asi-paren> has no <slot /> for the content passed to it" : "[clarusjs] <asi-paren> has no slot \"" + __cl_k + '"');
  const { label = 'Count' } = __cl_props;
  const props = { label };
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(__cl_props, ["label","data-cl-persist"]), ...__cl_opts?.marks };
  (() => console.debug('setup'))()
                                                                        
  let count = (0)
  return __cl_island("asi-paren", "/src/components/asi-paren.tscl?import", { label, ...(__cl_opts?.class && { __cl_class: __cl_opts.class }) }, "<!-- #844: the script's first line starts with (: the generated line before it ends with ; -->\n<button" + __cl_passedHtml(__cl_attrs, ["style","class"]) + __cl_attrHtml("style", (__cl_attrs.style)) + __cl_attrHtml("class", ["cl-c-asi-paren-131i3t", (__cl_class)].join("")) + " data-cl-e=\"0\">" + "<!--[0-->" + __cl_escape(props.label) + "<!--]-->" + ": " + "<!--[1-->" + __cl_escape(count) + "<!--]-->" + "</button>", { count }, __cl_opts?.attach, __cl_opts?.paths, __cl_props["data-cl-persist"]);
}
export { __cl_render as render }
