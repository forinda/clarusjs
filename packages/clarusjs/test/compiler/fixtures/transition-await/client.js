import { state, derived, on as __cl_on, awaited as __cl_awaited, escape as __cl_escape, attrHtml as __cl_attrHtml, blockHtml as __cl_blockHtml } from 'clarusjs/runtime'
import { transitionBlock as __cl_tb } from 'clarusjs/motion'

function __cl_attach(__cl_root, __cl_props = {}, __cl_state) {
  const __cl_class = __cl_props.__cl_class ? " " + __cl_props.__cl_class : "";
  const id = state(__cl_state && "id" in __cl_state ? __cl_state.id : 1)
  const load = (n) => new Promise((ok) => setTimeout(() => ok('Report ' + n), 300))
  const report = derived(() => load(id.get()))

  __cl_on(__cl_root, 0, "click", ($event) => { id.set(id.get() + 1) });
  const __cl_a0 = __cl_awaited(() => report.get());
  __cl_tb(__cl_root, 0, () => __cl_a0.k(), [
    { html: () => "\n      <p>Loading…</p>\n    ", wire: () => {} },
    { html: () => ((title) => "\n      <h2>" + __cl_escape(title) + "</h2>\n    ")(__cl_a0.v()), wire: () => {} },
    { html: () => ((error) => "\n      <p role=\"alert\">Couldn't load it.</p>\n    ")(__cl_a0.v()), wire: () => {} },
  ], 'fade', ({ mode: 'out-in' }));
}
export { __cl_attach as attach }
