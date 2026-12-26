import { state, holes as __cl_holes, text as __cl_text, on as __cl_on, attr as __cl_attr, batch as __cl_batch } from 'clarusjs/runtime'

function __cl_attach(__cl_root, __cl_props = {}, __cl_state) {
  const __cl_class = __cl_props.__cl_class ? " " + __cl_props.__cl_class : "";
  const __cl_p0 = state(__cl_props["data-x"]);
  const __cl_p1 = state(__cl_props["aria-note"] === undefined ? ('none') : __cl_props["aria-note"]);
  const label = state(__cl_props.label);
  const props = { get "data-x"() { return __cl_p0.get() }, get "aria-note"() { return __cl_p1.get() }, get label() { return label.get() } };
  // #1474: props whose names aren't identifiers, read as props['data-x']
                                                                                                                    
  const open = state(__cl_state && "open" in __cl_state ? __cl_state.open : false)

  const __cl_h = __cl_holes(__cl_root);
  __cl_text(__cl_h[0], () => label.get());
  __cl_text(__cl_h[1], () => open.get() ? props['aria-note'] : '');
  __cl_attr(__cl_root, 0, "title", () => (props['data-x']));
  __cl_on(__cl_root, 0, "click", ($event) => { open.set(!open.get()) });
  return (__cl_p) => __cl_batch(() => {
    __cl_p0.set(__cl_p["data-x"]);
    __cl_p1.set(__cl_p["aria-note"] === undefined ? ('none') : __cl_p["aria-note"]);
    label.set(__cl_p.label);
  });
}
export { __cl_attach as attach }
