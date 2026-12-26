import { state, on as __cl_on, block as __cl_block, awaited as __cl_awaited, escape as __cl_escape, attrHtml as __cl_attrHtml, blockHtml as __cl_blockHtml } from 'clarusjs/runtime'

function __cl_attach(__cl_root, __cl_props = {}, __cl_state) {
  const __cl_class = __cl_props.__cl_class ? " " + __cl_props.__cl_class : "";
  const user = state(__cl_state && "user" in __cl_state ? __cl_state.user : 1)
  const posts = (id) => fetch(`/api/posts?user=${id}`).then((r) => r.json())

  const __cl_a0 = __cl_awaited(() => posts(user.get()), __cl_root);
  __cl_block(__cl_root, 0, () => __cl_a0.k(), [
    { html: () => "\n    <p>Loading…</p>\n  ", wire: () => {} },
    { html: () => ((list) => "\n    <p>" + __cl_escape(list.length) + " posts</p>\n    <button data-cl-e=\"0\">Next user</button>\n  ")(__cl_a0.v()), wire: () => {
      const list = __cl_a0.v();
      __cl_on(__cl_root, 0, "click", ($event) => { user.set(user.get() + 1) });
    } },
    { html: () => "", wire: () => {} },
  ]);
}
export { __cl_attach as attach }
