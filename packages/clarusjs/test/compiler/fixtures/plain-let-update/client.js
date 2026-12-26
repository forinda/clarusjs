import { holes as __cl_holes, text as __cl_text, on as __cl_on } from 'clarusjs/runtime'

function __cl_attach(__cl_root, __cl_props = {}, __cl_state) {
  const __cl_class = __cl_props.__cl_class ? " " + __cl_props.__cl_class : "";
  let count = 0
  function inc() {
    count++
  }

  const __cl_h = __cl_holes(__cl_root);
  __cl_text(__cl_h[0], () => count);
  __cl_on(__cl_root, 0, "click", ($event) => { inc() });
}
export { __cl_attach as attach }
