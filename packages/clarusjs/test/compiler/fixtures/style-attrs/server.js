import { escape as __cl_escape, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, passed as __cl_passed } from 'clarusjs/runtime/server'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && ![].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <style-attrs> has no <slot /> for the content passed to it" : "[clarusjs] <style-attrs> has no slot \"" + __cl_k + '"');
  if (__cl_opts?.attach) throw new Error("[clarusjs] <style-attrs> has no <script>, so attach=\"" + __cl_opts.attach + '" does nothing');
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(__cl_props, []), ...__cl_opts?.marks };
  return "<section" + __cl_attrHtml("class", ["card cl-c-style-attrs-15rq3nn", (__cl_class)].join("")) + __cl_passedHtml(__cl_attrs, ["class","style"]) + __cl_attrHtml("style", (__cl_attrs.style)) + ">\n  <p>Hi</p>\n</section>";
}
export { __cl_render as render }
