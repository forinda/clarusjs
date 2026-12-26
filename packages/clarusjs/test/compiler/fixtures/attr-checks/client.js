import { state, on as __cl_on, attr as __cl_attr, batch as __cl_batch } from 'clarusjs/runtime'

function __cl_attach(__cl_root, __cl_props = {}, __cl_state) {
  const __cl_class = __cl_props.__cl_class ? " " + __cl_props.__cl_class : "";
  let __cl_attrs = __cl_props.__cl_attrs ?? {};
  const open = state(__cl_state && "open" in __cl_state ? __cl_state.open : Math.random() > 1)
  const user = state(__cl_state && "user" in __cl_state ? __cl_state.user : { name: 'a' })

  __cl_attr(__cl_root, 0, "aria-expanded", () => (("aria-expanded" in __cl_attrs ? __cl_attrs["aria-expanded"] : (open.get()))));
  __cl_attr(__cl_root, 0, "aria-live", () => (("aria-live" in __cl_attrs ? __cl_attrs["aria-live"] : (open.get()))));
  __cl_attr(__cl_root, 1, "title", () => ["by ", (user.get())].join(""));
  __cl_attr(__cl_root, 1, "class", () => ["note ", (open.get() && 'open')].filter((__cl_v) => __cl_v !== false).join(""));
  __cl_on(__cl_root, 0, "click", ($event) => { open.set(!open.get()) });
  return (__cl_p) => __cl_batch(() => {
    __cl_attrs = __cl_p.__cl_attrs ?? {};
  });
}
export { __cl_attach as attach }
