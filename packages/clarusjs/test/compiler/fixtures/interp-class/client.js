import { state, on as __cl_on, attr as __cl_attr, classValue as __cl_classValue } from 'clarusjs/runtime'

function __cl_attach(__cl_root, __cl_props = {}, __cl_state) {
  const __cl_class = __cl_props.__cl_class ? " " + __cl_props.__cl_class : "";
  const wide = state(__cl_state && "wide" in __cl_state ? __cl_state.wide : false)
  const size = state(__cl_state && "size" in __cl_state ? __cl_state.size : 0)

  __cl_attr(__cl_root, 0, "class", () => ["card ", (wide.get() && 'wide'), " btn-", (size.get())].filter((__cl_v) => __cl_v !== false).join(""));
  __cl_attr(__cl_root, 1, "title", () => ["size ", (size.get())].join(""));
  __cl_attr(__cl_root, 1, "class", () => (__cl_classValue([["note ", (wide.get() && 'note-wide')].filter((__cl_v) => __cl_v !== false).join(''), { "big": (wide.get()) }])));
  __cl_on(__cl_root, 0, "click", ($event) => { wide.set(!wide.get()) });
}
export { __cl_attach as attach }
