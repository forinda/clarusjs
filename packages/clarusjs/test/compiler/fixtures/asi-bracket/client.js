import { state, holes as __cl_holes, text as __cl_text, on as __cl_on, batch as __cl_batch } from 'clarusjs/runtime'

function __cl_attach(__cl_root, __cl_props = {}, __cl_state) {
  const __cl_class = __cl_props.__cl_class ? " " + __cl_props.__cl_class : "";
  const step = state(__cl_props.step === undefined ? (1) : __cl_props.step);
  ['a', 'b'].forEach((x) => console.debug(x))
                                                    
  const count = state(__cl_state && "count" in __cl_state ? __cl_state.count : 0)

  const __cl_h = __cl_holes(__cl_root);
  __cl_text(__cl_h[0], () => count.get());
  __cl_on(__cl_root, 0, "click", ($event) => { count.set(count.get() + (step.get())) });
  return (__cl_p) => __cl_batch(() => {
    step.set(__cl_p.step === undefined ? (1) : __cl_p.step);
  });
}
export { __cl_attach as attach }
