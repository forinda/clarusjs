import { at as __cl_at, escape as __cl_escape, island as __cl_island, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, forHtml as __cl_forHtml, forRows as __cl_rows, forRow as __cl_row, passed as __cl_passed } from 'clarusjs/runtime/server'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && ![].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <path-writes> has no <slot /> for the content passed to it" : "[clarusjs] <path-writes> has no slot \"" + __cl_k + '"');
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(__cl_props, ["data-cl-persist"]), ...__cl_opts?.marks };
  let todos = ([{ id: 1, text: 'a', done: false, tags: ['new'] }])
  let seen = (new Map())
  void ((__cl_a0) => ((__cl_p) => (todos = __cl_p[0], __cl_p[1]))(__cl_at(todos, [], (__cl_o) => __cl_o.push(__cl_a0))))(({ id: 2, text: 'b', done: false, tags: ['new'] }))
  
  function toggle(i) {
    void ((__cl_a0, __cl_a1) => ((__cl_p) => (todos = __cl_p[0], __cl_p[1]))(__cl_at(todos, [__cl_a0], (__cl_o) => __cl_o.done = __cl_a1)))((i), (!todos[i].done))
    todos = __cl_at(todos, [i, "tags"], (__cl_o) => __cl_o.push('edited'))[0]
  }
  async function rename(i) {
    void ((__cl_a0, __cl_a1) => ((__cl_p) => (todos = __cl_p[0], __cl_p[1]))(__cl_at(todos, [__cl_a0], (__cl_o) => __cl_o.text = __cl_a1)))((i), (await Promise.resolve('renamed')))
  }
  function forget(i) {
    const removed = ((__cl_p) => (todos = __cl_p[0], __cl_p[1]))(__cl_at(todos, [], (__cl_o) => __cl_o.splice(i, 1)))
    seen = __cl_at(seen, [], (__cl_o) => __cl_o.set(removed[0].id, true))[0]
    return removed
  }
  return __cl_island("path-writes", "/src/components/path-writes.tscl?import", { ...(__cl_opts?.class && { __cl_class: __cl_opts.class }) }, "<ul" + __cl_passedHtml(__cl_attrs, ["style","class"]) + __cl_attrHtml("style", (__cl_attrs.style)) + __cl_attrHtml("class", ["cl-c-path-writes-kljcl9", (__cl_class)].join("")) + ">\n  " + __cl_forHtml(0, __cl_rows(todos, "src/components/path-writes.tscl:20:14: @for (t of todos)"), __cl_row("src/components/path-writes.tscl:20:14: @for (t of todos)", (t, $index) => "\n    <li><button type=\"button\" data-cl-e=\"0\">" + "<!--[0-->" + __cl_escape(t.text) + "<!--]-->" + " " + "<!--[1-->" + __cl_escape(t.done) + "<!--]-->" + "</button></li>\n  "), null, __cl_row("src/components/path-writes.tscl:20:14: @for (t of todos)", (t, $index) => t.id)) + "\n  <button type=\"button\" data-cl-e=\"1\">reset</button>\n</ul>", { todos, seen }, __cl_opts?.attach, __cl_opts?.paths, __cl_props["data-cl-persist"]);
}
export { __cl_render as render }
