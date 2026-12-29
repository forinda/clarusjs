import { model as __cl_model, escape as __cl_escape, island as __cl_island, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, passed as __cl_passed } from 'clarusjs/runtime/server'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && ![].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <model-options-writes> has no <slot /> for the content passed to it" : "[clarusjs] <model-options-writes> has no slot \"" + __cl_k + '"');
  let { count = 0 } = __cl_props;
  const __cl_raw_count = count;
  const __cl_s_count = __cl_model(count, { get: (v) => Math.max(0, v), set: (v) => Math.round(v) });
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(__cl_props, ["count","data-cl-persist"]), ...__cl_opts?.marks };
  // Kept rounded; the script writes it as it starts, so the server sends it through set and get too
                                                                                                  
  __cl_s_count.set(2.6)
  const reset = (count        ) => count
  count = __cl_s_count.get();
  return __cl_island("model-options-writes", "/src/components/model-options-writes.tscl?import", { count: __cl_raw_count, ...(__cl_opts?.class && { __cl_class: __cl_opts.class }) }, "<button type=\"button\"" + __cl_passedHtml(__cl_attrs, ["type","style","class"]) + __cl_attrHtml("style", (__cl_attrs.style)) + __cl_attrHtml("class", ["cl-c-model-options-writes-189omry", (__cl_class)].join("")) + " data-cl-e=\"0\">" + "<!--[0-->" + __cl_escape(count) + "<!--]-->" + "</button>", undefined, __cl_opts?.attach, __cl_opts?.paths, __cl_props["data-cl-persist"]);
}
export { __cl_render as render }
