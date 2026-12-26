import { state, on as __cl_on, styleProps as __cl_styleProps } from 'clarusjs/runtime'

function __cl_attach(__cl_root, __cl_props = {}, __cl_state) {
  const __cl_class = __cl_props.__cl_class ? " " + __cl_props.__cl_class : "";
  const __cl_cx = __cl_props.__cl_cx;
  const tone = state(__cl_state && "tone" in __cl_state ? __cl_state.tone : 'red')

  __cl_styleProps(__cl_root, 0, { "color": () => tone.get() });
  __cl_on(__cl_root, 0, "click", ($event) => { tone.set('blue') });
}
export { __cl_attach as attach }
