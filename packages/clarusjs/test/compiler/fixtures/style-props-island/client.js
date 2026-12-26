import { state, on as __cl_on, attr as __cl_attr, styleProps as __cl_styleProps, styleValue as __cl_styleValue } from 'clarusjs/runtime'

function __cl_attach(__cl_root, __cl_props = {}, __cl_state) {
  const __cl_class = __cl_props.__cl_class ? " " + __cl_props.__cl_class : "";
  const hue = state(__cl_state && "hue" in __cl_state ? __cl_state.hue : 180)

  __cl_styleProps(__cl_root, 0, { "--hue": () => hue.get(), "font-size": () => hue.get() > 200 ? '2em' : null });
  __cl_attr(__cl_root, 1, "style", () => (__cl_styleValue([({ color: 'red' }), { "--hue": (hue.get()) }])));
  __cl_on(__cl_root, 0, "click", ($event) => { hue.set(hue.get() + 1) });
}
export { __cl_attach as attach }
