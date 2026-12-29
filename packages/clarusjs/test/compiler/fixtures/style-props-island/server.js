import { escape as __cl_escape, island as __cl_island, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, styleValue as __cl_styleValue, passed as __cl_passed } from 'clarusjs/runtime/server'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && ![].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <style-props-island> has no <slot /> for the content passed to it" : "[clarusjs] <style-props-island> has no slot \"" + __cl_k + '"');
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(__cl_props, ["data-cl-persist"]), ...__cl_opts?.marks };
  let hue = (180)
  return __cl_island("style-props-island", "/src/components/style-props-island.tscl?import", { ...(__cl_opts?.class && { __cl_class: __cl_opts.class }) }, "<div" + __cl_passedHtml(__cl_attrs, ["style","class"]) + __cl_attrHtml("style", (__cl_attrs.style)) + __cl_attrHtml("class", ["cl-c-style-props-island-56bmg9", (__cl_class)].join("")) + ">\n  <p" + __cl_attrHtml("style", (__cl_styleValue(["margin: 0", { "--hue": (hue) }, { "fontSize": (hue > 200 ? '2em' : null) }]))) + " data-cl-a=\"0\" data-cl-e=\"0\">Own properties</p>\n  <p" + __cl_attrHtml("style", (__cl_styleValue([({ color: 'red' }), { "--hue": (hue) }]))) + " data-cl-a=\"1\">Whole style</p>\n</div>", { hue }, __cl_opts?.attach, __cl_opts?.paths, __cl_props["data-cl-persist"]);
}
export { __cl_render as render }
