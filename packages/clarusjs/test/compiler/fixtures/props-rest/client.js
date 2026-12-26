import { state, holes as __cl_holes, text as __cl_text, on as __cl_on, attr as __cl_attr, batch as __cl_batch } from 'clarusjs/runtime'

function __cl_attach(__cl_root, __cl_props = {}, __cl_state) {
  const __cl_class = __cl_props.__cl_class ? " " + __cl_props.__cl_class : "";
  let __cl_attrs = __cl_props.__cl_attrs ?? {};
  const __cl_p_tone = state(__cl_props.tone === undefined ? ('plain') : __cl_props.tone);
  const label = state(__cl_props.label === undefined ? ('') : __cl_props.label);
  const props = { get tone() { return __cl_p_tone.get() }, get label() { return label.get() } };
  const { tone, ...rest } = props
  const open = state(__cl_state && "open" in __cl_state ? __cl_state.open : false)

  const __cl_h = __cl_holes(__cl_root);
  __cl_text(__cl_h[0], () => open.get() ? 'Close' : 'Open');
  __cl_attr(__cl_root, 0, "data-tone", () => (("data-tone" in __cl_attrs ? __cl_attrs["data-tone"] : (tone))));
  __cl_attr(__cl_root, 0, "aria-label", () => (("aria-label" in __cl_attrs ? __cl_attrs["aria-label"] : (rest.label))));
  __cl_on(__cl_root, 0, "click", ($event) => { open.set(!open.get()) });
  return (__cl_p) => __cl_batch(() => {
    __cl_attrs = __cl_p.__cl_attrs ?? {};
    __cl_p_tone.set(__cl_p.tone === undefined ? ('plain') : __cl_p.tone);
    label.set(__cl_p.label === undefined ? ('') : __cl_p.label);
  });
}
export { __cl_attach as attach }
