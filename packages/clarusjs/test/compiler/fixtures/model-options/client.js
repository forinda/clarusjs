import { holes as __cl_holes, text as __cl_text, on as __cl_on, modelInput as __cl_modelInput, batch as __cl_batch } from 'clarusjs/runtime'

function __cl_attach(__cl_root, __cl_props = {}, __cl_state) {
  const __cl_class = __cl_props.__cl_class ? " " + __cl_props.__cl_class : "";
  const count = __cl_modelInput(__cl_root, "count", __cl_props.count === undefined ? (0) : __cl_props.count, {
    get: (v) => Math.max(0, v),
    set(v) {
      if (v > 10) throw new RangeError('at most 10')
      return Math.round(v)
    },
  });
  // Read never below zero; written rounded, and never past 10

  const __cl_h = __cl_holes(__cl_root);
  __cl_text(__cl_h[0], () => count.get());
  __cl_on(__cl_root, 0, "click", ($event) => { count.set(count.get() + 1) });
  return (__cl_p) => __cl_batch(() => {
    count.own(__cl_p.count === undefined ? (0) : __cl_p.count);
  });
}
export { __cl_attach as attach }
