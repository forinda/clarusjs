import { state, holes as __cl_holes, text as __cl_text, on as __cl_on, escape as __cl_escape, attrHtml as __cl_attrHtml, forHtml as __cl_forHtml } from 'clarusjs/runtime'
import { transitionFor as __cl_tf } from 'clarusjs/motion'

function __cl_attach(__cl_root, __cl_props = {}, __cl_state) {
  const __cl_class = __cl_props.__cl_class ? " " + __cl_props.__cl_class : "";
  const items = state(__cl_state && "items" in __cl_state ? __cl_state.items : [{ id: 1, text: 'One' }, { id: 2, text: 'Two' }])
  const next = state(__cl_state && "next" in __cl_state ? __cl_state.next : 3)
  function add() {
    items.set([...items.get(), { id: next.get(), text: `Item ${next.get()}` }])
    next.set(next.get() + 1)
  }

  __cl_on(__cl_root, 1, "click", ($event) => { add() });
  __cl_tf(__cl_root, 0, () => items.get(), (item, $index) => item.id, {
    html: (item, $index) => "\n        <li>\n          " + "<!--[0-->" + __cl_escape(item.text) + "<!--]-->" + "\n          <button type=\"button\" data-cl-e=\"0\">Remove</button>\n        </li>\n      ",
    wire: (__cl_c1, item, $index) => {
      const __cl_h = __cl_holes(__cl_c1);
      __cl_text(__cl_h[0], () => item.get().text);
      __cl_on(__cl_c1, 0, "click", ($event) => { items.set(items.get().filter((i) => i.id !== item.get().id)) });
    },
  }, {
    html: () => "\n        <li>Nothing yet</li>\n      ",
    wire: (__cl_c1) => {},
  }, 'fade', ({ duration: 150 }));
}
export { __cl_attach as attach }
