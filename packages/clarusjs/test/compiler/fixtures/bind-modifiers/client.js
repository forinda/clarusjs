import { state, holes as __cl_holes, text as __cl_text, on as __cl_on, attr as __cl_attr } from 'clarusjs/runtime'

function __cl_attach(__cl_root, __cl_props = {}, __cl_state) {
  const __cl_class = __cl_props.__cl_class ? " " + __cl_props.__cl_class : "";
  const name = state(__cl_state && "name" in __cl_state ? __cl_state.name : '')
  const age = state(__cl_state && "age" in __cl_state ? __cl_state.age : 30)
  const bio = state(__cl_state && "bio" in __cl_state ? __cl_state.bio : '')

  const __cl_h = __cl_holes(__cl_root);
  __cl_text(__cl_h[0], () => name.get());
  __cl_text(__cl_h[1], () => age.get());
  __cl_text(__cl_h[2], () => bio.get());
  __cl_attr(__cl_root, 0, "value", () => (name.get()));
  __cl_attr(__cl_root, 1, "value", () => (age.get()));
  __cl_attr(__cl_root, 2, "value", () => (bio.get()));
  __cl_on(__cl_root, 0, "input", ($event) => { if (!$event.isComposing) { name.set($event.target.value.trim()) } });
  __cl_on(__cl_root, 0, "compositionend", ($event) => { name.set($event.target.value.trim()) });
  __cl_on(__cl_root, 1, "input", ($event) => { if (!$event.isComposing) { age.set(((__cl_v) => (isNaN(parseFloat(__cl_v)) ? __cl_v : parseFloat(__cl_v)))($event.target.value)) } });
  __cl_on(__cl_root, 1, "compositionend", ($event) => { age.set(((__cl_v) => (isNaN(parseFloat(__cl_v)) ? __cl_v : parseFloat(__cl_v)))($event.target.value)) });
  __cl_on(__cl_root, 2, "change", ($event) => { bio.set($event.target.value.trim()) });
}
export { __cl_attach as attach }
