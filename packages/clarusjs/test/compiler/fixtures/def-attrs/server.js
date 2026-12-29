import { escape as __cl_escape, attr as __cl_attrHtml, spreadHtml as __cl_spreadHtml, classValue as __cl_classValue, styleValue as __cl_styleValue, passed as __cl_passed } from 'clarusjs/runtime/server'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && ![].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <def-attrs> has no <slot /> for the content passed to it" : "[clarusjs] <def-attrs> has no slot \"" + __cl_k + '"');
  if (__cl_opts?.attach) throw new Error("[clarusjs] <def-attrs> only declares, so attach=\"" + __cl_opts.attach + '" does nothing');
  const { label = '' } = __cl_props;
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(__cl_props, ["label"], !!__cl_opts && 'cx' in __cl_opts && !__cl_opts.l || ["title","accesskey","autofocus","inert","popover","spellcheck","translate","draggable","contenteditable","enterkeyhint","inputmode","autocapitalize","disabled","form","name","formaction","formenctype","formmethod","formnovalidate","formtarget","type","value","checked","placeholder","required","readonly","multiple","min","max","step","minlength","maxlength","pattern","size","accept","alt","src","width","height","list","autocomplete","dirname","capture","popovertarget","popovertargetaction"]), ...__cl_opts?.marks };
  const attrs = __cl_attrs;
  
  return "<div" + __cl_attrHtml("class", ["field cl-c-def-attrs-n0w81", (__cl_class)].join("")) + ">\n  <label for=\"f\">" + __cl_escape(label) + "</label>\n  <input id=\"f\"" + __cl_spreadHtml((attrs), ["id","style","class"], "input", "src/components/def-attrs.tscl:7:17") + __cl_attrHtml("style", (__cl_styleValue([((attrs) || {}).style]))) + __cl_attrHtml("class", (__cl_classValue([((attrs) || {}).class]))) + ">\n</div>";
}
export { __cl_render as render }
