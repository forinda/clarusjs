import { escape as __cl_escape, island as __cl_island, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, blockHtml as __cl_blockHtml, forHtml as __cl_forHtml, forRows as __cl_rows, forRow as __cl_row, regionHtml as __cl_regionHtml, sync as __cl_sync, passed as __cl_passed, depth as __cl_depth } from 'clarusjs/runtime/server'
import { render as __cl_render_uiMenu } from './menu.tscl'
import { render as __cl_render_uiItem } from './item.tscl'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && ![].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <row-context> has no <slot /> for the content passed to it" : "[clarusjs] <row-context> has no slot \"" + __cl_k + '"');
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(__cl_props, ["data-cl-persist"]), ...__cl_opts?.marks };
  const __cl_cx = __cl_opts?.cx;
  const __cl_d = __cl_depth(__cl_opts, "row-context");
  let items = (['a'])
  let show = (false)
  return __cl_island("row-context", "/src/components/row-context.tscl?import", { ...(__cl_opts?.class && { __cl_class: __cl_opts.class }) }, "<div" + __cl_passedHtml(__cl_attrs, ["style","class"]) + __cl_attrHtml("style", (__cl_attrs.style)) + __cl_attrHtml("class", ["cl-c-row-context-o05syt", (__cl_class)].join("")) + ">\n<button data-cl-e=\"0\">toggle</button>\n" + __cl_regionHtml(0, () => __cl_sync(__cl_render_uiMenu({ id: "m1" }, { "default": (_, __cl_cx) => "\n  " + __cl_forHtml(0, __cl_rows(items, "src/components/row-context.tscl:10:15: @for (it of items)"), __cl_row("src/components/row-context.tscl:10:15: @for (it of items)", (it, $index) => " " + __cl_regionHtml(1, () => __cl_sync(__cl_render_uiItem({ l: it }, undefined, { cx: __cl_cx, d: __cl_d }), "uiItem", "row-context")) + " "), null, __cl_row("src/components/row-context.tscl:10:15: @for (it of items)", (it, $index) => it)) + "\n  " + __cl_blockHtml(0, (show ? 0 : 1), [() => " " + __cl_sync(__cl_render_uiItem({ l: "c" }, undefined, { cx: __cl_cx, d: __cl_d }), "uiItem", "row-context") + " ", () => " <p>none</p> "]) + "\n" }, { cx: __cl_cx, d: __cl_d }), "uiMenu", "row-context")) + "\n</div>", { items, show }, __cl_opts?.attach, __cl_opts?.paths, __cl_props["data-cl-persist"]);
}
export { __cl_render as render }
