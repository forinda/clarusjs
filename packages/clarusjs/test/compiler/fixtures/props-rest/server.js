import { escape as __cl_escape, island as __cl_island, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, passed as __cl_passed, shipAttrs as __cl_shipAttrs } from 'clarusjs/runtime/server'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && ![].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <props-rest> has no <slot /> for the content passed to it" : "[clarusjs] <props-rest> has no slot \"" + __cl_k + '"');
  const { tone: __cl_p_tone = 'plain', label = '' } = __cl_props;
  const props = { tone: __cl_p_tone, label };
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(__cl_props, ["tone","label","data-cl-persist"]), ...__cl_opts?.marks };
  const { tone, ...rest } = props
  let open = (false)
  return __cl_island("props-rest", "/src/components/props-rest.tscl?import", { tone: __cl_p_tone, label, ...(__cl_opts?.class && { __cl_class: __cl_opts.class }), ...__cl_shipAttrs(__cl_attrs, ["data-tone","aria-label"]) }, "<!-- #830: the script destructures its props object, a prop's name and a rest: the prop it names gets a __cl_ local -->\n<button" + __cl_attrHtml("data-tone", (("data-tone" in __cl_attrs ? __cl_attrs["data-tone"] : (tone)))) + __cl_attrHtml("aria-label", (("aria-label" in __cl_attrs ? __cl_attrs["aria-label"] : (rest.label)))) + __cl_passedHtml(__cl_attrs, ["data-tone","aria-label","style","class"]) + __cl_attrHtml("style", (__cl_attrs.style)) + __cl_attrHtml("class", ["cl-c-props-rest-8a81e8", (__cl_class)].join("")) + " data-cl-a=\"0\" data-cl-e=\"0\">" + "<!--[0-->" + __cl_escape(open ? 'Close' : 'Open') + "<!--]-->" + "</button>", { open }, __cl_opts?.attach, __cl_opts?.paths, __cl_props["data-cl-persist"]);
}
export { __cl_render as render }
