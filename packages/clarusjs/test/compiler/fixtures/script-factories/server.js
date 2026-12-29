import { escape as __cl_escape, island as __cl_island, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, classValue as __cl_classValue, forHtml as __cl_forHtml, forRows as __cl_rows, forRow as __cl_row, passed as __cl_passed } from 'clarusjs/runtime/server'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && ![].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <script-factories> has no <slot /> for the content passed to it" : "[clarusjs] <script-factories> has no slot \"" + __cl_k + '"');
  const { max = 5 } = __cl_props;
  const props = { max };
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(__cl_props, ["max","data-cl-persist"]), ...__cl_opts?.marks };
  const emit = () => true;
  /** The star under the pointer; 0 for none. */
  let hovered = (0)
  /** What a screen reader says for the star. */
  const label = (n        )         => (n === 1 ? '1 star' : `${n} stars`)
  return __cl_island("script-factories", "/src/components/script-factories.tscl?import", { max, ...(__cl_opts?.class && { __cl_class: __cl_opts.class }) }, "<span" + __cl_attrHtml("class", ["stars cl-c-script-factories-1e3ahg5", (__cl_class)].join("")) + ("role" in __cl_attrs ? "" : " role=\"group\"") + ("aria-label" in __cl_attrs ? "" : " aria-label=\"Rate\"") + __cl_passedHtml(__cl_attrs, ["class","style"]) + __cl_attrHtml("style", (__cl_attrs.style)) + ">\n  " + __cl_forHtml(0, __cl_rows(Array.from({ length: props.max }, (_, i) => i + 1), "src/components/script-factories.tscl:15:14: @for (n of Array.from({ length: props.max }, (_, i) => i + 1))"), __cl_row("src/components/script-factories.tscl:15:14: @for (n of Array.from({ length: props.max }, (_, i) => i + 1))", (n, $index) => "\n    <button type=\"button\"" + __cl_attrHtml("aria-label", (label(n))) + __cl_attrHtml("class", (__cl_classValue(["star", (n <= hovered ? 'star on' : 'star')]))) + " data-cl-a=\"0\" data-cl-e=\"0\">\n      ★\n    </button>\n  "), null, __cl_row("src/components/script-factories.tscl:15:14: @for (n of Array.from({ length: props.max }, (_, i) => i + 1))", (n, $index) => n)) + "\n</span>", { hovered }, __cl_opts?.attach, __cl_opts?.paths, __cl_props["data-cl-persist"]);
}
export { __cl_render as render }
