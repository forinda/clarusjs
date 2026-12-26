import { state, holes as __cl_holes, text as __cl_text, on as __cl_on, attr as __cl_attr } from 'clarusjs/runtime'
import { useId as uid } from 'clarusjs/runtime'

function __cl_attach(__cl_root, __cl_props = {}, __cl_state) {
  const __cl_class = __cl_props.__cl_class ? " " + __cl_props.__cl_class : "";
  const id = __cl_state && "id" in __cl_state ? __cl_state.id : uid(), label = 'More'
  let hint = __cl_state && "hint" in __cl_state ? __cl_state.hint : uid()
  const open = state(__cl_state && "open" in __cl_state ? __cl_state.open : false)

  const __cl_h = __cl_holes(__cl_root);
  __cl_text(__cl_h[0], () => label);
  __cl_attr(__cl_root, 0, "aria-controls", () => (id));
  __cl_attr(__cl_root, 0, "aria-describedby", () => (hint));
  __cl_attr(__cl_root, 1, "id", () => (hint));
  __cl_attr(__cl_root, 2, "id", () => (id));
  __cl_attr(__cl_root, 2, "hidden", () => (!open.get()));
  __cl_on(__cl_root, 0, "click", ($event) => { open.set(!open.get()) });
}
export { __cl_attach as attach }
