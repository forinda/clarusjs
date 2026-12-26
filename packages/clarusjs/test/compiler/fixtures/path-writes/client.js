import { write as __cl_write } from 'clarusjs/runtime'
import { state, holes as __cl_holes, text as __cl_text, on as __cl_on, forBlock as __cl_for, batch as __cl_batch, escape as __cl_escape, attrHtml as __cl_attrHtml, forHtml as __cl_forHtml } from 'clarusjs/runtime'

function __cl_attach(__cl_root, __cl_props = {}, __cl_state) {
  const __cl_class = __cl_props.__cl_class ? " " + __cl_props.__cl_class : "";
  const todos = state(__cl_state && "todos" in __cl_state ? __cl_state.todos : [{ id: 1, text: 'a', done: false, tags: ['new'] }])
  const seen = state(__cl_state && "seen" in __cl_state ? __cl_state.seen : new Map())
  void ((__cl_a0) => __cl_write(todos, [], (__cl_o) => __cl_o.push(__cl_a0)))(({ id: 2, text: 'b', done: false, tags: ['new'] }))
  
  function toggle(i) {
    void ((__cl_a0, __cl_a1) => __cl_write(todos, [__cl_a0], (__cl_o) => __cl_o.done = __cl_a1))((i), (!todos.get()[i].done))
    __cl_write(todos, [i, "tags"], (__cl_o) => __cl_o.push('edited'))
  }
  async function rename(i) {
    void ((__cl_a0, __cl_a1) => __cl_write(todos, [__cl_a0], (__cl_o) => __cl_o.text = __cl_a1))((i), (await Promise.resolve('renamed')))
  }
  function forget(i) {
    const removed = __cl_write(todos, [], (__cl_o) => __cl_o.splice(i, 1))
    __cl_write(seen, [], (__cl_o) => __cl_o.set(removed[0].id, true))
    return removed
  }
  __cl_batch(() => { if (__cl_state && "todos" in __cl_state) todos.set(__cl_state.todos) })

  __cl_on(__cl_root, 1, "click", ($event) => { __cl_write(seen, [], (__cl_o) => __cl_o.clear()); __cl_write(todos, [0, "tags"], (__cl_o) => __cl_o.length = 0) });
  __cl_for(__cl_root, 0, () => todos.get(), (t, $index) => t.id, {
    html: (t, $index) => "\n    <li><button type=\"button\" data-cl-e=\"0\">" + "<!--[0-->" + __cl_escape(t.text) + "<!--]-->" + " " + "<!--[1-->" + __cl_escape(t.done) + "<!--]-->" + "</button></li>\n  ",
    wire: (__cl_c1, t, $index) => {
      const __cl_h = __cl_holes(__cl_c1);
      __cl_text(__cl_h[0], () => t.get().text);
      __cl_text(__cl_h[1], () => t.get().done);
      __cl_on(__cl_c1, 0, "click", ($event) => { toggle($index.get()) });
    },
    lazy: { on: ["click"], deps: () => { }, sel: [] },
  }, null);
}
export { __cl_attach as attach }
