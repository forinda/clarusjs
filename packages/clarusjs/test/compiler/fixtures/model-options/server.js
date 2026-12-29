import { model as __cl_model, escape as __cl_escape, island as __cl_island, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, passed as __cl_passed } from 'clarusjs/runtime/server'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && ![].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <model-options> has no <slot /> for the content passed to it" : "[clarusjs] <model-options> has no slot \"" + __cl_k + '"');
  let { count = 0 } = __cl_props;
  const __cl_raw_count = count;
  const __cl_s_count = __cl_model(count, {
    get: (v) => Math.max(0, v),
    set(v) {
      if (v > 10) throw new RangeError('at most 10')
      return Math.round(v)
    },
  });
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(__cl_props, ["count","data-cl-persist"]), ...__cl_opts?.marks };
  // Read never below zero; written rounded, and never past 10
  count = __cl_s_count.get();
  return __cl_island("model-options", "/src/components/model-options.tscl?import", { count: __cl_raw_count, ...(__cl_opts?.class && { __cl_class: __cl_opts.class }) }, "<button type=\"button\"" + __cl_passedHtml(__cl_attrs, ["type","style","class"]) + __cl_attrHtml("style", (__cl_attrs.style)) + __cl_attrHtml("class", ["cl-c-model-options-b3qql5", (__cl_class)].join("")) + " data-cl-e=\"0\">" + "<!--[0-->" + __cl_escape(count) + "<!--]-->" + "</button>", undefined, __cl_opts?.attach, __cl_opts?.paths, __cl_props["data-cl-persist"]);
}
export { __cl_render as render }
