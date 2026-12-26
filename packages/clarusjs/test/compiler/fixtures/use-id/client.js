import { state, on as __cl_on, attr as __cl_attr } from 'clarusjs/runtime'
import { useId } from 'clarusjs/runtime'

function __cl_attach(__cl_root, __cl_props = {}, __cl_state) {
  const __cl_class = __cl_props.__cl_class ? " " + __cl_props.__cl_class : "";
  const id = __cl_state && "id" in __cl_state ? __cl_state.id : useId()
  const open = state(__cl_state && "open" in __cl_state ? __cl_state.open : false)

  __cl_attr(__cl_root, 0, "aria-controls", () => (id + '-panel'));
  __cl_attr(__cl_root, 0, "aria-expanded", () => (open.get()));
  __cl_attr(__cl_root, 1, "id", () => (id + '-panel'));
  __cl_attr(__cl_root, 1, "hidden", () => (!open.get()));
  __cl_on(__cl_root, 0, "click", ($event) => { open.set(!open.get()) });
}
export { __cl_attach as attach }
