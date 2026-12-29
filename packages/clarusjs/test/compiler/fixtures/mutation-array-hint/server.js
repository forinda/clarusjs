import { at as __cl_at, escape as __cl_escape, island as __cl_island, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, passed as __cl_passed } from 'clarusjs/runtime/server'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && ![].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <mutation-array-hint> has no <slot /> for the content passed to it" : "[clarusjs] <mutation-array-hint> has no slot \"" + __cl_k + '"');
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(__cl_props, ["data-cl-persist"]), ...__cl_opts?.marks };
  let todos = ([{ id: 1, done: false, tags: []             }])
  function finish(i        ) {
    todos = __cl_at(todos, [i], (__cl_o) => __cl_o.done = true)[0]
    todos = __cl_at(todos, [i, "tags"], (__cl_o) => __cl_o.push('done'))[0]
  }
  return __cl_island("mutation-array-hint", "/src/components/mutation-array-hint.tscl?import", { ...(__cl_opts?.class && { __cl_class: __cl_opts.class }) }, "<button type=\"button\"" + __cl_passedHtml(__cl_attrs, ["type","style","class"]) + __cl_attrHtml("style", (__cl_attrs.style)) + __cl_attrHtml("class", ["cl-c-mutation-array-hint-ea29nq", (__cl_class)].join("")) + " data-cl-e=\"0\">" + "<!--[0-->" + __cl_escape(todos.filter((t) => t.done).length) + "<!--]-->" + "</button>", { todos }, __cl_opts?.attach, __cl_opts?.paths, __cl_props["data-cl-persist"]);
}
export { __cl_render as render }
