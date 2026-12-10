import { state, holes as __cl_holes, text as __cl_text, on as __cl_on } from 'clarusjs/runtime'

export function attach(__cl_root, __cl_props = {}, __cl_state) {
  const __cl_class = __cl_props.__cl_class ? " " + __cl_props.__cl_class : "";
  const a = state(__cl_state && "a" in __cl_state ? __cl_state.a : 1)
  const b = state(__cl_state && "b" in __cl_state ? __cl_state.b : 2)
  const more = state(__cl_state && "more" in __cl_state ? __cl_state.more : [])
  function swap() { ((__cl_v, __cl_n = {}, __cl_d0 = __cl_n, __cl_d1 = __cl_n) => { try { ([__cl_d0, __cl_d1] = __cl_v) } finally { __cl_d0 !== __cl_n && a.set(__cl_d0); __cl_d1 !== __cl_n && b.set(__cl_d1) } return __cl_v })(([b.get(), a.get()])) }
  function load(p                           ) { (((__cl_v, __cl_n = {}, __cl_d0 = a.get(), __cl_d1 = __cl_n) => { try { ({ a: __cl_d0, b: __cl_d1 = __cl_d0 } = __cl_v) } finally { __cl_d0 !== __cl_n && a.set(__cl_d0); __cl_d1 !== __cl_n && b.set(__cl_d1) } return __cl_v })((p))) }

  const __cl_h = __cl_holes(__cl_root);
  __cl_text(__cl_h[0], () => a.get());
  __cl_text(__cl_h[1], () => b.get());
  __cl_text(__cl_h[2], () => more.get().length);
  __cl_on(__cl_root, 0, "click", ($event) => { swap() });
  __cl_on(__cl_root, 1, "click", ($event) => { ((__cl_v, __cl_n = {}, __cl_d0 = __cl_n, __cl_d1 = __cl_n) => { try { ([__cl_d0, ...__cl_d1] = __cl_v) } finally { __cl_d0 !== __cl_n && a.set(__cl_d0); __cl_d1 !== __cl_n && more.set(__cl_d1) } return __cl_v })(([b.get(), a.get(), b.get()])) });
  __cl_on(__cl_root, 2, "click", ($event) => { load({ a: 5 }) });
}
