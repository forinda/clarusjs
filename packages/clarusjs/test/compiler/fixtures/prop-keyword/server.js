import { escape as __cl_escape, island as __cl_island, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, passed as __cl_passed } from 'clarusjs/runtime/server'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && ![].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <prop-keyword> has no <slot /> for the content passed to it" : "[clarusjs] <prop-keyword> has no slot \"" + __cl_k + '"');
  const { class: __cl_p_class, default: __cl_p_default = 'none', label } = __cl_props;
  const props = { class: __cl_p_class, default: __cl_p_default, label };
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(__cl_props, ["class","default","label","data-cl-persist"]), ...__cl_opts?.marks };
  // #1473: props named with reserved words, read as props.class and props.default
                                                                                                         
  let open = (false)
  return __cl_island("prop-keyword", "/src/components/prop-keyword.tscl?import", { class: __cl_p_class, default: __cl_p_default, label, ...(__cl_opts?.class && { __cl_class: __cl_opts.class }) }, "<button" + __cl_attrHtml("title", (props.class)) + __cl_passedHtml(__cl_attrs, ["title","style","class"]) + __cl_attrHtml("style", (__cl_attrs.style)) + __cl_attrHtml("class", ["cl-c-prop-keyword-ayolz8", (__cl_class)].join("")) + " data-cl-a=\"0\" data-cl-e=\"0\">" + "<!--[0-->" + __cl_escape(label) + "<!--]-->" + ": " + "<!--[1-->" + __cl_escape(open ? props.default : '') + "<!--]-->" + "</button>", { open }, __cl_opts?.attach, __cl_opts?.paths, __cl_props["data-cl-persist"]);
}
export { __cl_render as render }
