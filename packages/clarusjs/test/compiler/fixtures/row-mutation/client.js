import { write as __cl_write } from 'clarusjs/runtime'
import { row as __cl_row } from 'clarusjs/runtime'
import { state, holes as __cl_holes, text as __cl_text, on as __cl_on, forBlock as __cl_for, escape as __cl_escape, attrHtml as __cl_attrHtml, forHtml as __cl_forHtml } from 'clarusjs/runtime'

function __cl_attach(__cl_root, __cl_props = {}, __cl_state) {
  const __cl_class = __cl_props.__cl_class ? " " + __cl_props.__cl_class : "";
  const todos = state(__cl_state && "todos" in __cl_state ? __cl_state.todos : [{ id: 1, done: false, tags: []             }])

  __cl_for(__cl_root, 0, () => todos.get(), (t, $index) => t.id, {
    html: (t, $index) => "\n    <li><button type=\"button\" data-cl-e=\"0\">" + "<!--[0-->" + __cl_escape(t.done) + "<!--]-->" + "</button></li>\n  ",
    wire: (__cl_c1, t, $index) => {
      const __cl_h = __cl_holes(__cl_c1);
      __cl_text(__cl_h[0], () => t.get().done);
      __cl_on(__cl_c1, 0, "click", ($event) => { __cl_write(todos, [__cl_row(() => [todos.get(), $index.get(), t.get()], (t) => (t.id))], (__cl_o) => __cl_o.done = true); __cl_write(todos, [__cl_row(() => [todos.get(), $index.get(), t.get()], (t) => (t.id)), "tags"], (__cl_o) => __cl_o.push(1)) });
    },
    lazy: { on: ["click"], deps: () => { }, sel: [] },
  }, null);
}
export { __cl_attach as attach }
