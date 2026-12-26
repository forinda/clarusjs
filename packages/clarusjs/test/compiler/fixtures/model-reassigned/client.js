import { holes as __cl_holes, text as __cl_text, on as __cl_on, modelInput as __cl_modelInput, batch as __cl_batch } from 'clarusjs/runtime'

function __cl_attach(__cl_root, __cl_props = {}, __cl_state) {
  const __cl_class = __cl_props.__cl_class ? " " + __cl_props.__cl_class : "";
  const value = __cl_modelInput(__cl_root, "value", __cl_props.value === undefined ? ('') : __cl_props.value);
  function pick(v        ) { value.set(v) }

  const __cl_h = __cl_holes(__cl_root);
  __cl_text(__cl_h[0], () => value.get());
  __cl_on(__cl_root, 0, "click", ($event) => { pick('a') });
  return (__cl_p) => __cl_batch(() => {
    value.own(__cl_p.value === undefined ? ('') : __cl_p.value);
  });
}
export { __cl_attach as attach }
