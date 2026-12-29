import { escape as __cl_escape, island as __cl_island, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, passed as __cl_passed } from 'clarusjs/runtime/server'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && ![].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <model-reassigned> has no <slot /> for the content passed to it" : "[clarusjs] <model-reassigned> has no slot \"" + __cl_k + '"');
  let { value = '' } = __cl_props;
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(__cl_props, ["value","data-cl-persist"]), ...__cl_opts?.marks };
  function pick(v        ) { value = v }
  return __cl_island("model-reassigned", "/src/components/model-reassigned.tscl?import", { value, ...(__cl_opts?.class && { __cl_class: __cl_opts.class }) }, "<button" + __cl_passedHtml(__cl_attrs, ["style","class"]) + __cl_attrHtml("style", (__cl_attrs.style)) + __cl_attrHtml("class", ["cl-c-model-reassigned-167emnm", (__cl_class)].join("")) + " data-cl-e=\"0\">" + "<!--[0-->" + __cl_escape(value) + "<!--]-->" + "</button>", undefined, __cl_opts?.attach, __cl_opts?.paths, __cl_props["data-cl-persist"]);
}
export { __cl_render as render }
