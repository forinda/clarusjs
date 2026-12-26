import { state, holes as __cl_holes, text as __cl_text, on as __cl_on } from 'clarusjs/runtime'

function __cl_attach(__cl_root, __cl_props = {}, __cl_state) {
  const __cl_class = __cl_props.__cl_class ? " " + __cl_props.__cl_class : "";
  const __cl_cx = __cl_props.__cl_cx;
  const $slots = __cl_state?.$slots ?? {};
  const n = state(__cl_state && "n" in __cl_state ? __cl_state.n : 0)

  const __cl_h = __cl_holes(__cl_root);
  __cl_text(__cl_h[0], () => n.get());
  __cl_on(__cl_root, 0, "click", ($event) => { n.set(n.get() + 1) });
  if ($slots.help) {

    } else {
      const __cl_h = __cl_holes(__cl_root);
      __cl_text(__cl_h[1], () => n.get() * 2);
    };
}
export { __cl_attach as attach }
