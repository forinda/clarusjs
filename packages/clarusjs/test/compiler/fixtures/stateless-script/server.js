import { escape as __cl_escape, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, passed as __cl_passed } from 'clarusjs/runtime/server'
import { useId } from 'clarusjs/runtime'

export function render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (![].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <stateless-script> has no <slot /> for the content passed to it" : "[clarusjs] <stateless-script> has no slot \"" + __cl_k + '"');
  if (__cl_opts?.attach) throw new Error("[clarusjs] <stateless-script> is stateless: its script only declares (imports, types, defProps(), defContext(), useId()), so attach=\"" + __cl_opts.attach + '" does nothing');
  const { label, hint = '' } = __cl_props;
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...__cl_passed(__cl_props, ["label","hint"]), ...__cl_opts?.marks };
  const id = useId()
  return "<p" + __cl_attrHtml("id", (id)) + __cl_attrHtml("title", (hint)) + __cl_passedHtml(__cl_attrs, ["id","title","style","class"]) + __cl_attrHtml("style", (__cl_attrs.style)) + __cl_attrHtml("class", ["cl-c-stateless-script-1e4uhzt", (__cl_class)].join("")) + ">" + __cl_escape(label) + "</p>";
}
