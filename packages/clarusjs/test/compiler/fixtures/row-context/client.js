import { state, on as __cl_on, block as __cl_block, forBlock as __cl_for, region as __cl_region, contextAt as __cl_cxAt, untrack as __cl_untrack, escape as __cl_escape, attrHtml as __cl_attrHtml, blockHtml as __cl_blockHtml, forHtml as __cl_forHtml, regionHtml as __cl_regionHtml } from 'clarusjs/runtime'
import { render as __cl_render_uiMenu } from './menu.tscl?render'
import { render as __cl_render_uiItem } from './item.tscl?render'

export function attach(__cl_root, __cl_props = {}, __cl_state) {
  const __cl_class = __cl_props.__cl_class ? " " + __cl_props.__cl_class : "";
  const __cl_cx = __cl_props.__cl_cx;
  const __cl_own = __cl_cx;
  const items = state(__cl_state && "items" in __cl_state ? __cl_state.items : ['a'])
  const show = state(__cl_state && "show" in __cl_state ? __cl_state.show : false)

  __cl_on(__cl_root, 0, "click", ($event) => { show.set(!show.get()) });
  let __cl_f0;
  __cl_region(__cl_root, 0, (__cl_cx) => __cl_render_uiMenu({ id: "m1" }, { "default": (_, __cl_cx) => (__cl_f0 = __cl_cx, __cl_untrack(() => "\n  " + __cl_forHtml(0, items.get(), (it, $index) => " " + __cl_regionHtml(1, () => __cl_render_uiItem({ l: it }, undefined, { cx: __cl_cx })) + " ", null, (it, $index) => it) + "\n  " + __cl_blockHtml(0, (show.get() ? 0 : 1), [() => " " + __cl_render_uiItem({ l: "c" }, undefined, { cx: __cl_cx }) + " ", () => " <p>none</p> "]) + "\n")) }, { cx: __cl_cx }), () => ((__cl_cx) => {
      __cl_for(__cl_root, 0, () => items.get(), (it, $index) => it, {
    html: (it, $index, __cl_list, __cl_at, __cl_cx = __cl_cxAt(__cl_at, __cl_root, __cl_own)) => " " + __cl_regionHtml(1, () => __cl_render_uiItem({ l: it }, undefined, { cx: __cl_cx })) + " ",
    wire: (__cl_c1, it, $index) => {
      __cl_region(__cl_c1, 1, (__cl_cx) => __cl_render_uiItem({ l: it.get() }, undefined, { cx: __cl_cx }), () => {}, __cl_cx);
    },
  }, null);
      __cl_block(__cl_root, 0, () => (show.get() ? 0 : 1), [
    { html: (__cl_at, __cl_cx = __cl_cxAt(__cl_at, __cl_root, __cl_own)) => " " + __cl_render_uiItem({ l: "c" }, undefined, { cx: __cl_cx }) + " ", wire: () => {} },
    { html: () => " <p>none</p> ", wire: () => {} },
  ]);
    })(__cl_f0 ?? __cl_cx), __cl_cx);
}
