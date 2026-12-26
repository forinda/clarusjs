import { state, holes as __cl_holes, text as __cl_text, on as __cl_on, attr as __cl_attr, block as __cl_block, forBlock as __cl_for, batch as __cl_batch, escape as __cl_escape, attrHtml as __cl_attrHtml, blockHtml as __cl_blockHtml, forHtml as __cl_forHtml } from 'clarusjs/runtime'

function __cl_attach(__cl_root, __cl_props = {}, __cl_state) {
  const __cl_class = __cl_props.__cl_class ? " " + __cl_props.__cl_class : "";
  const user = state(__cl_props.user);
  const items = state(__cl_props.items);
  const text = state(__cl_state && "text" in __cl_state ? __cl_state.text : '')
  const picked = state(__cl_state && "picked" in __cl_state ? __cl_state.picked : null)
  async function save(item      )                { picked.set(item) }
  const focus = (e            ) => e.relatedTarget

  const __cl_h = __cl_holes(__cl_root);
  __cl_text(__cl_h[0], () => user.get() .name);
  __cl_text(__cl_h[1], () => text.get());
  __cl_text(__cl_h[4], () => text.get());
  __cl_attr(__cl_root, 0, "value", () => (text.get()));
  __cl_on(__cl_root, 0, "input", ($event) => { text.set(($event.target                    ).value) });
  __cl_on(__cl_root, 0, "focus", ($event) => { ((e            ) => focus(e))($event) });
  __cl_block(__cl_root, 0, () => (picked.get() ? 0 : -1), [
    { html: () => " <b>" + "<!--[2-->" + __cl_escape(picked.get() .name) + "<!--]-->" + "</b> ", wire: () => {
      const __cl_h = __cl_holes(__cl_root);
      __cl_text(__cl_h[2], () => picked.get() .name);
    } },
  ]);
  __cl_for(__cl_root, 0, () => items.get(), (item, $index) => item.name, {
    html: (item, $index) => "\n    " + __cl_blockHtml(1, (item.done ? 0 : -1), [() => "\n      <button data-cl-e=\"1\">" + "<!--[3-->" + __cl_escape((item.done           ) ? 'done' : item.name) + "<!--]-->" + "</button>\n    "]) + "\n  ",
    wire: (__cl_c1, item, $index) => {
      __cl_block(__cl_c1, 1, () => (item.get().done ? 0 : -1), [
    { html: () => "\n      <button data-cl-e=\"1\">" + "<!--[3-->" + __cl_escape((item.get().done           ) ? 'done' : item.get().name) + "<!--]-->" + "</button>\n    ", wire: () => {
      const __cl_h = __cl_holes(__cl_c1);
      __cl_text(__cl_h[3], () => (item.get().done           ) ? 'done' : item.get().name);
      __cl_on(__cl_c1, 1, "click", async ($event) => { await save(item.get()        ) });
    } },
  ]);
    },
  }, null);
  return (__cl_p) => __cl_batch(() => {
    user.set(__cl_p.user);
    items.set(__cl_p.items);
  });
}
export { __cl_attach as attach }
