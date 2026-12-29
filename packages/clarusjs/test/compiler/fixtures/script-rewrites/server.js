import { escape as __cl_escape, island as __cl_island, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, passed as __cl_passed } from 'clarusjs/runtime/server'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && ![].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <script-rewrites> has no <slot /> for the content passed to it" : "[clarusjs] <script-rewrites> has no slot \"" + __cl_k + '"');
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(__cl_props, ["data-cl-persist"]), ...__cl_opts?.marks };
  let first = ('Ada')
  let last = ('Lovelace')
  let clicks = (0)
  let total = (0)
  function reset() {
    first = last = ''
    total = (clicks += 1)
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
  return __cl_island("script-rewrites", "/src/components/script-rewrites.tscl?import", { ...(__cl_opts?.class && { __cl_class: __cl_opts.class }) }, "<form" + __cl_passedHtml(__cl_attrs, ["style","class"]) + __cl_attrHtml("style", (__cl_attrs.style)) + __cl_attrHtml("class", ["cl-c-script-rewrites-x1fdwe", (__cl_class)].join("")) + ">\n  <p>" + "<!--[0-->" + __cl_escape(first) + "<!--]-->" + " " + "<!--[1-->" + __cl_escape(last) + "<!--]-->" + " (" + "<!--[2-->" + __cl_escape(label('short')) + "<!--]-->" + " " + "<!--[3-->" + __cl_escape(Names.short) + "<!--]-->" + ")</p>\n  <button type=\"button\" data-cl-e=\"0\">Reset</button>\n  <button type=\"button\" data-cl-e=\"1\">Zero</button>\n  <output>" + "<!--[4-->" + __cl_escape(total) + "<!--]-->" + "</output>\n</form>", { first, last, clicks, total }, __cl_opts?.attach, __cl_opts?.paths, __cl_props["data-cl-persist"]);
}
export { __cl_render as render }
