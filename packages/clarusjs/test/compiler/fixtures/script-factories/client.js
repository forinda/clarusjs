import { state, on as __cl_on, attr as __cl_attr, forBlock as __cl_for, emit as __cl_emit, declare as __cl_declare, batch as __cl_batch, escape as __cl_escape, attrHtml as __cl_attrHtml, forHtml as __cl_forHtml, classValue as __cl_classValue } from 'clarusjs/runtime'

function __cl_attach(__cl_root, __cl_props = {}, __cl_state) {
  const __cl_class = __cl_props.__cl_class ? " " + __cl_props.__cl_class : "";
  __cl_declare(__cl_root, ["rate"]);
  const emit = (name, value, info) => __cl_emit(__cl_root, name, value, info);
  const max = state(__cl_props.max === undefined ? (5) : __cl_props.max);
  const props = { get max() { return max.get() } };
  /** The star under the pointer; 0 for none. */
  const hovered = state(__cl_state && "hovered" in __cl_state ? __cl_state.hovered : 0)
  /** What a screen reader says for the star. */
  const label = (n        )         => (n === 1 ? '1 star' : `${n} stars`)

  __cl_for(__cl_root, 0, () => Array.from({ length: props.max }, (_, i) => i + 1), (n, $index) => n, {
    html: (n, $index) => "\n    <button type=\"button\"" + __cl_attrHtml("aria-label", (label(n))) + __cl_attrHtml("class", (__cl_classValue(["star", (n <= hovered.get() ? 'star on' : 'star')]))) + " data-cl-a=\"0\" data-cl-e=\"0\">\n      ★\n    </button>\n  ",
    wire: (__cl_c1, n, $index) => {
      __cl_attr(__cl_c1, 0, "aria-label", () => (label(n.get())));
      __cl_attr(__cl_c1, 0, "class", () => (__cl_classValue(["star", (n.get() <= hovered.get() ? 'star on' : 'star')])));
      __cl_on(__cl_c1, 0, "mouseenter", ($event) => { hovered.set(n.get()) });
      __cl_on(__cl_c1, 0, "mouseleave", ($event) => { hovered.set(0) });
      __cl_on(__cl_c1, 0, "click", ($event) => { emit('rate', n.get(), { reason: 'click', event: $event }) });
    },
  }, null);
  return (__cl_p) => __cl_batch(() => {
    max.set(__cl_p.max === undefined ? (5) : __cl_p.max);
  });
}
export { __cl_attach as attach }
