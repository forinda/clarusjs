import { holes as __cl_holes, text as __cl_text, on as __cl_on } from 'clarusjs/runtime'
import { state, derived              } from 'clarusjs/runtime'

function __cl_attach(__cl_root, __cl_props = {}, __cl_state) {
  const __cl_class = __cl_props.__cl_class ? " " + __cl_props.__cl_class : "";
  // #1129: the script imports state() and derived() itself; the compiler doesn't import them a second time.
                                                                
  const count = state(__cl_state && "count" in __cl_state ? __cl_state.count : 0)
  const double = derived(() => count.get() * 2)

  const __cl_h = __cl_holes(__cl_root);
  __cl_text(__cl_h[0], () => count.get());
  __cl_text(__cl_h[1], () => double.get());
  __cl_on(__cl_root, 0, "click", ($event) => { count.set(count.get() + 1) });
}
export { __cl_attach as attach }
