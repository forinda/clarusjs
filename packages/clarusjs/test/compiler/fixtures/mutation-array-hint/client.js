import { write as __cl_write } from 'clarusjs/runtime'
import { state, holes as __cl_holes, text as __cl_text, on as __cl_on } from 'clarusjs/runtime'

function __cl_attach(__cl_root, __cl_props = {}, __cl_state) {
  const __cl_class = __cl_props.__cl_class ? " " + __cl_props.__cl_class : "";
  const todos = state(__cl_state && "todos" in __cl_state ? __cl_state.todos : [{ id: 1, done: false, tags: []             }])
  function finish(i        ) {
    __cl_write(todos, [i], (__cl_o) => __cl_o.done = true)
    __cl_write(todos, [i, "tags"], (__cl_o) => __cl_o.push('done'))
  }

  const __cl_h = __cl_holes(__cl_root);
  __cl_text(__cl_h[0], () => todos.get().filter((t) => t.done).length);
  __cl_on(__cl_root, 0, "click", ($event) => { finish(0) });
}
export { __cl_attach as attach }
