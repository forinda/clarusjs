import { state, holes as __cl_holes, text as __cl_text, on as __cl_on, attr as __cl_attr, batch as __cl_batch } from 'clarusjs/runtime'

function __cl_attach(__cl_root, __cl_props = {}, __cl_state) {
  const __cl_class = __cl_props.__cl_class ? " " + __cl_props.__cl_class : "";
  const __cl_p_class = state(__cl_props.class);
  const __cl_p_default = state(__cl_props.default === undefined ? ('none') : __cl_props.default);
  const label = state(__cl_props.label);
  const props = { get class() { return __cl_p_class.get() }, get default() { return __cl_p_default.get() }, get label() { return label.get() } };
  // #1473: props named with reserved words, read as props.class and props.default
                                                                                                         
  const open = state(__cl_state && "open" in __cl_state ? __cl_state.open : false)

  const __cl_h = __cl_holes(__cl_root);
  __cl_text(__cl_h[0], () => label.get());
  __cl_text(__cl_h[1], () => open.get() ? props.default : '');
  __cl_attr(__cl_root, 0, "title", () => (props.class));
  __cl_on(__cl_root, 0, "click", ($event) => { open.set(!open.get()) });
  return (__cl_p) => __cl_batch(() => {
    __cl_p_class.set(__cl_p.class);
    __cl_p_default.set(__cl_p.default === undefined ? ('none') : __cl_p.default);
    label.set(__cl_p.label);
  });
}
export { __cl_attach as attach }
