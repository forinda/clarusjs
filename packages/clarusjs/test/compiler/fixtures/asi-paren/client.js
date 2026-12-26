import { state, holes as __cl_holes, text as __cl_text, on as __cl_on, batch as __cl_batch } from 'clarusjs/runtime'

function __cl_attach(__cl_root, __cl_props = {}, __cl_state) {
  const __cl_class = __cl_props.__cl_class ? " " + __cl_props.__cl_class : "";
  const label = state(__cl_props.label === undefined ? ('Count') : __cl_props.label);
  const props = { get label() { return label.get() } };
  (() => console.debug('setup'))()
                                                                        
  const count = state(__cl_state && "count" in __cl_state ? __cl_state.count : 0)

  const __cl_h = __cl_holes(__cl_root);
  __cl_text(__cl_h[0], () => props.label);
  __cl_text(__cl_h[1], () => count.get());
  __cl_on(__cl_root, 0, "click", ($event) => { count.set(count.get() + 1) });
  return (__cl_p) => __cl_batch(() => {
    label.set(__cl_p.label === undefined ? ('Count') : __cl_p.label);
  });
}
export { __cl_attach as attach }
