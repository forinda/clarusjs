import { state, on as __cl_on, attr as __cl_attr, prop as __cl_prop, block as __cl_block, escape as __cl_escape, attrHtml as __cl_attrHtml, blockHtml as __cl_blockHtml } from 'clarusjs/runtime'

function __cl_attach(__cl_root, __cl_props = {}, __cl_state) {
  const __cl_class = __cl_props.__cl_class ? " " + __cl_props.__cl_class : "";
  const mixed = state(__cl_state && "mixed" in __cl_state ? __cl_state.mixed : true)
  const stream = state(__cl_state && "stream" in __cl_state ? __cl_state.stream : null)
  const live = state(__cl_state && "live" in __cl_state ? __cl_state.live : false)

  __cl_prop(__cl_root, 0, "indeterminate", () => (mixed.get()));
  __cl_attr(__cl_root, 0, "title", () => (mixed.get() ? 'Some' : 'All'));
  __cl_on(__cl_root, 0, "click", ($event) => { mixed.set(!mixed.get()); live.set(!live.get()) });
  __cl_block(__cl_root, 0, () => (live.get() ? 0 : -1), [
    { html: () => "\n    <video" + "" + " muted data-cl-a=\"1\"></video>\n  ", wire: () => {
      __cl_prop(__cl_root, 1, "srcObject", () => (stream.get()));
    } },
  ]);
}
export { __cl_attach as attach }
