import { state, derived, holes as __cl_holes, text as __cl_text, on as __cl_on, batch as __cl_batch } from 'clarusjs/runtime'

function __cl_attach(__cl_root, __cl_props = {}, __cl_state) {
  const __cl_class = __cl_props.__cl_class ? " " + __cl_props.__cl_class : "";
  const n = state(__cl_state && "n" in __cl_state ? __cl_state.n : 0)
  const double = derived(() => n.get() * 2)
  n.set(n.get() + 1)
  const items = state(__cl_state && "items" in __cl_state ? __cl_state.items : [1])
  items.set([...items.get(), 2])
  const untouched = state(__cl_state && "untouched" in __cl_state ? __cl_state.untouched : 'a')
  const add = () => ((__cl_v) => (n.set(__cl_v + 1), __cl_v))(n.get())
  __cl_batch(() => { if (__cl_state && "n" in __cl_state) n.set(__cl_state.n); if (__cl_state && "items" in __cl_state) items.set(__cl_state.items) })

  const __cl_h = __cl_holes(__cl_root);
  __cl_text(__cl_h[0], () => n.get());
  __cl_text(__cl_h[1], () => double.get());
  __cl_text(__cl_h[2], () => items.get().length);
  __cl_text(__cl_h[3], () => untouched.get());
  __cl_on(__cl_root, 0, "click", ($event) => { add() });
}
export { __cl_attach as attach }
