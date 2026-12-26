import { state, holes as __cl_holes, text as __cl_text, on as __cl_on } from 'clarusjs/runtime'

function __cl_attach(__cl_root, __cl_props = {}, __cl_state) {
  const __cl_class = __cl_props.__cl_class ? " " + __cl_props.__cl_class : "";
  const first = state(__cl_state && "first" in __cl_state ? __cl_state.first : 'Ada')
  const last = state(__cl_state && "last" in __cl_state ? __cl_state.last : 'Lovelace')
  const clicks = state(__cl_state && "clicks" in __cl_state ? __cl_state.clicks : 0)
  const total = state(__cl_state && "total" in __cl_state ? __cl_state.total : 0)
  function reset() {
    first.set(((__cl_v) => (last.set(__cl_v), __cl_v))(''))
    total.set(((__cl_v) => (clicks.set(__cl_v), __cl_v))(clicks.get() + (1)))
  }
  function label(kind) {
    switch (kind) {
      case 'short':
        let first = 'A.'
        return first
      default:
        return 'Ada'
    }
  }
  class Names {
    static short
    static {
      let last = 'L.'
      Names.short = last
    }
  }

  const __cl_h = __cl_holes(__cl_root);
  __cl_text(__cl_h[0], () => first.get());
  __cl_text(__cl_h[1], () => last.get());
  __cl_text(__cl_h[2], () => label('short'));
  __cl_text(__cl_h[3], () => Names.short);
  __cl_text(__cl_h[4], () => total.get());
  __cl_on(__cl_root, 0, "click", ($event) => { reset() });
  __cl_on(__cl_root, 1, "click", ($event) => { clicks.set(((__cl_v) => (total.set(__cl_v), __cl_v))(0)) });
}
export { __cl_attach as attach }
