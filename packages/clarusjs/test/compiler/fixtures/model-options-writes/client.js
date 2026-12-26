import { holes as __cl_holes, text as __cl_text, on as __cl_on, modelInput as __cl_modelInput, batch as __cl_batch } from 'clarusjs/runtime'

function __cl_attach(__cl_root, __cl_props = {}, __cl_state) {
  const __cl_class = __cl_props.__cl_class ? " " + __cl_props.__cl_class : "";
  const count = __cl_modelInput(__cl_root, "count", __cl_props.count === undefined ? (0) : __cl_props.count, { get: (v) => Math.max(0, v), set: (v) => Math.round(v) });
  // Kept rounded; the script writes it as it starts, so the server sends it through set and get too
                                                                                                  
  count.set(2.6)
  const reset = (count        ) => count

  const __cl_h = __cl_holes(__cl_root);
  __cl_text(__cl_h[0], () => count.get());
  __cl_on(__cl_root, 0, "click", ($event) => { count.set(count.get() + 1) });
  return (__cl_p) => __cl_batch(() => {
    count.own(__cl_p.count === undefined ? (0) : __cl_p.count);
  });
}
export { __cl_attach as attach }
