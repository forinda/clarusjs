import { state, on as __cl_on, attr as __cl_attr, forBlock as __cl_for, emit as __cl_emit, declare as __cl_declare, modelInput as __cl_modelInput, batch as __cl_batch, escape as __cl_escape, attrHtml as __cl_attrHtml, forHtml as __cl_forHtml } from 'clarusjs/runtime'

export function attach(__cl_root, __cl_props = {}, __cl_state) {
  const __cl_class = __cl_props.__cl_class ? " " + __cl_props.__cl_class : ""
  __cl_declare(__cl_root, ["rate"])
  const emit = (name, value, info) => __cl_emit(__cl_root, name, value, info)
  const max = state(__cl_props.max === undefined ? (5) : __cl_props.max)
  const value = __cl_modelInput(__cl_root, "value", __cl_props.value === undefined ? (0) : __cl_props.value)
  const props = { get max() { return max.get() } }
  /**
   * @typedef {object} Props
   * @property {number} [max] - How many stars.
   */
                      
                                            
     
                                               
                   
     
                               
                                 
                          
  /** What a screen reader says for the star. */
  const label = (n) => (n === 1 ? '1 star' : `${n} stars`)

  __cl_for(__cl_root, 0, () => Array.from({ length: props.max }, (_, i) => i + 1), (n, $index) => n, {
    html: (n, $index) => "\n    <button type=\"button\" class=\"star\"" + __cl_attrHtml("aria-label", (label(n))) + __cl_attrHtml("aria-pressed", (n <= value.get())) + " data-cl-a=\"0\" data-cl-e=\"0\">★</button>\n  ",
    wire: (__cl_c1, n, $index) => {
      __cl_attr(__cl_c1, 0, "aria-label", () => (label(n.get())))
      __cl_attr(__cl_c1, 0, "aria-pressed", () => (n.get() <= value.get()))
      __cl_on(__cl_c1, 0, "click", ($event) => { value.set(n.get()); emit('rate', n.get()) })
    },
  }, null)
  return (__cl_p) => __cl_batch(() => {
    max.set(__cl_p.max === undefined ? (5) : __cl_p.max)
    if (__cl_p.value !== __cl_props.value) value.own(__cl_p.value === undefined ? (0) : __cl_p.value)
    __cl_props = __cl_p
  })
}
