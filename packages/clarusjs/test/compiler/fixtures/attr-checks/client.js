import { state, on as __cl_on, attr as __cl_attr, styleValue as __cl_styleValue } from 'clarusjs/runtime'

export function attach(__cl_root, __cl_props = {}, __cl_state) {
  const __cl_class = __cl_props.__cl_class ? " " + __cl_props.__cl_class : ""
  const open = state(__cl_state && "open" in __cl_state ? __cl_state.open : Math.random() > 1)
  const user = state(__cl_state && "user" in __cl_state ? __cl_state.user : { name: 'a' })

  __cl_attr(__cl_root, 0, "aria-expanded", () => (open.get()))
  __cl_attr(__cl_root, 0, "aria-live", () => (open.get()))
  __cl_attr(__cl_root, 1, "title", () => ["by ", (user.get())].join(""))
  __cl_attr(__cl_root, 1, "class", () => ["note ", (open.get() && 'open')].filter((__cl_v) => __cl_v !== false).join(""))
  __cl_on(__cl_root, 0, "click", ($event) => { open.set(!open.get()) })
}
