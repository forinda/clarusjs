import { escape as __cl_escape, island as __cl_island, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, passed as __cl_passed } from 'clarusjs/runtime/server'

export function render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (![].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <model-options-writes> has no <slot /> for the content passed to it" : "[clarusjs] <model-options-writes> has no slot \"" + __cl_k + '"');
  let { count = 0 } = __cl_props;
  const __cl_raw_count = count;
  const __cl_o_count = { get: (v) => Math.max(0, v), set: (v) => Math.round(v) };
  if (__cl_o_count.get) count = __cl_o_count.get(count);
  const __cl_m_count = { get v() { return count }, set v(__cl_x) { if (__cl_o_count.set) __cl_x = __cl_o_count.set(__cl_x); count = __cl_o_count.get ? __cl_o_count.get(__cl_x) : __cl_x } };
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...__cl_passed(__cl_props, ["count","data-cl-persist"]), ...__cl_opts?.marks };
  // Kept rounded; the script writes it as it starts, so the server sends it through set and get too
                                                                                                  
  __cl_m_count.v = 2.6
  const reset = (count        ) => count
  return __cl_island("model-options-writes", "/src/components/model-options-writes.tscl?import", { count: __cl_raw_count, ...(__cl_opts?.class && { __cl_class: __cl_opts.class }) }, "<button type=\"button\"" + __cl_passedHtml(__cl_attrs, ["type","style","class"]) + __cl_attrHtml("style", (__cl_attrs.style)) + __cl_attrHtml("class", ["cl-c-model-options-writes-189omry", (__cl_class)].join("")) + " data-cl-e=\"0\">" + "<!--[0-->" + __cl_escape(count) + "<!--]-->" + "</button>", undefined, __cl_opts?.attach, __cl_opts?.paths, __cl_props["data-cl-persist"]);
}
