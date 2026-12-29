import { escape as __cl_escape, island as __cl_island, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, forHtml as __cl_forHtml, forRows as __cl_rows, forRow as __cl_row, passed as __cl_passed } from 'clarusjs/runtime/server'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && ![].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <script-factories-js> has no <slot /> for the content passed to it" : "[clarusjs] <script-factories-js> has no slot \"" + __cl_k + '"');
  let { max = 5, value = 0 } = __cl_props;
  const props = { max };
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(__cl_props, ["max","value","data-cl-persist"]), ...__cl_opts?.marks };
  const emit = () => true;
  /**
   * @typedef {object} Props
   * @property {number} [max] - How many stars.
   */
                      
                                            
     
                                               
                   
     
                               
                                 
                          
  /** What a screen reader says for the star. */
  const label = (n) => (n === 1 ? '1 star' : `${n} stars`)
  return __cl_island("script-factories-js", "/src/components/script-factories-js.tscl?import", { max, value, ...(__cl_opts?.class && { __cl_class: __cl_opts.class }) }, "<span" + __cl_attrHtml("class", ["stars cl-c-script-factories-js-x7achf", (__cl_class)].join("")) + ("role" in __cl_attrs ? "" : " role=\"group\"") + ("aria-label" in __cl_attrs ? "" : " aria-label=\"Rate\"") + __cl_passedHtml(__cl_attrs, ["class","style"]) + __cl_attrHtml("style", (__cl_attrs.style)) + ">\n  " + __cl_forHtml(0, __cl_rows(Array.from({ length: props.max }, (_, i) => i + 1), "src/components/script-factories-js.tscl:21:14: @for (n of Array.from({ length: props.max }, (_, i) => i + 1))"), __cl_row("src/components/script-factories-js.tscl:21:14: @for (n of Array.from({ length: props.max }, (_, i) => i + 1))", (n, $index) => "\n    <button type=\"button\" class=\"star\"" + __cl_attrHtml("aria-label", (label(n))) + __cl_attrHtml("aria-pressed", (n <= value)) + " data-cl-a=\"0\" data-cl-e=\"0\">★</button>\n  "), null, __cl_row("src/components/script-factories-js.tscl:21:14: @for (n of Array.from({ length: props.max }, (_, i) => i + 1))", (n, $index) => n)) + "\n</span>", undefined, __cl_opts?.attach, __cl_opts?.paths, __cl_props["data-cl-persist"]);
}
export { __cl_render as render }
