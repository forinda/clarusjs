import { escape as __cl_escape, island as __cl_island, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, passed as __cl_passed } from 'clarusjs/runtime/server'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && ![].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <prop-quoted> has no <slot /> for the content passed to it" : "[clarusjs] <prop-quoted> has no slot \"" + __cl_k + '"');
  const { "data-x": __cl_p0, "aria-note": __cl_p1 = 'none', label } = __cl_props;
  const props = { "data-x": __cl_p0, "aria-note": __cl_p1, label };
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(__cl_props, ["data-x","aria-note","label","data-cl-persist"]), ...__cl_opts?.marks };
  // #1474: props whose names aren't identifiers, read as props['data-x']
                                                                                                                    
  let open = (false)
  return __cl_island("prop-quoted", "/src/components/prop-quoted.tscl?import", { "data-x": __cl_p0, "aria-note": __cl_p1, label, ...(__cl_opts?.class && { __cl_class: __cl_opts.class }) }, "<button" + __cl_attrHtml("title", (props['data-x'])) + __cl_passedHtml(__cl_attrs, ["title","style","class"]) + __cl_attrHtml("style", (__cl_attrs.style)) + __cl_attrHtml("class", ["cl-c-prop-quoted-1h1h0g3", (__cl_class)].join("")) + " data-cl-a=\"0\" data-cl-e=\"0\">" + "<!--[0-->" + __cl_escape(label) + "<!--]-->" + ": " + "<!--[1-->" + __cl_escape(open ? props['aria-note'] : '') + "<!--]-->" + "</button>", { open }, __cl_opts?.attach, __cl_opts?.paths, __cl_props["data-cl-persist"]);
}
export { __cl_render as render }
