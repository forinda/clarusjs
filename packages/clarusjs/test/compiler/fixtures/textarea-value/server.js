import { escape as __cl_escape, island as __cl_island, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, passed as __cl_passed } from 'clarusjs/runtime/server'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && ![].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <textarea-value> has no <slot /> for the content passed to it" : "[clarusjs] <textarea-value> has no slot \"" + __cl_k + '"');
  const { start = '' } = __cl_props;
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(__cl_props, ["start","data-cl-persist"]), ...__cl_opts?.marks };
  let note = (start)
  return __cl_island("textarea-value", "/src/components/textarea-value.tscl?import", { start, ...(__cl_opts?.class && { __cl_class: __cl_opts.class }) }, "<div" + __cl_passedHtml(__cl_attrs, ["style","class"]) + __cl_attrHtml("style", (__cl_attrs.style)) + __cl_attrHtml("class", ["cl-c-textarea-value-jzpviv", (__cl_class)].join("")) + ">\n<label>Note <textarea" + __cl_attrHtml("data-cl-path", ("")) + " rows=\"3\"" + "" + " data-cl-a=\"0\" data-cl-e=\"0\">\n" + __cl_escape(note) + "</textarea></label>\n<textarea readonly" + "" + " data-cl-a=\"1\">\n" + __cl_escape('Draft: ' + note) + "</textarea>\n</div>", { note }, __cl_opts?.attach, __cl_opts?.paths, __cl_props["data-cl-persist"]);
}
export { __cl_render as render }
