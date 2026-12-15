import { state, on as __cl_on, attr as __cl_attr } from 'clarusjs/runtime'
import { useId as uid } from 'clarusjs/runtime'

export function attach(__cl_root, __cl_props = {}, __cl_state) {
  const __cl_class = __cl_props.__cl_class ? " " + __cl_props.__cl_class : "";
  const id = __cl_state && "id" in __cl_state ? __cl_state.id : uid()
  let hint = __cl_state && "hint" in __cl_state ? __cl_state.hint : uid()
  const open = state(__cl_state && "open" in __cl_state ? __cl_state.open : false)

  __cl_attr(__cl_root, 0, "aria-controls", () => (id));
  __cl_attr(__cl_root, 0, "aria-describedby", () => (hint));
  __cl_attr(__cl_root, 1, "id", () => (hint));
  __cl_attr(__cl_root, 2, "id", () => (id));
  __cl_attr(__cl_root, 2, "hidden", () => (!open.get()));
  __cl_on(__cl_root, 0, "click", ($event) => { open.set(!open.get()) });
}
