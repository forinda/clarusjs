import { escape as __cl_escape, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, passed as __cl_passed } from 'clarusjs/runtime/server'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && ![].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <html-nesting> has no <slot /> for the content passed to it" : "[clarusjs] <html-nesting> has no slot \"" + __cl_k + '"');
  if (__cl_opts?.attach) throw new Error("[clarusjs] <html-nesting> has no <script>, so attach=\"" + __cl_opts.attach + '" does nothing');
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(__cl_props, []), ...__cl_opts?.marks };
  return "<div" + __cl_passedHtml(__cl_attrs, ["style","class"]) + __cl_attrHtml("style", (__cl_attrs.style)) + __cl_attrHtml("class", ["cl-c-html-nesting-fb2mj3", (__cl_class)].join("")) + ">\n  <p>\n    Intro\n    " + (true ? ("\n      <div>a block closes the paragraph</div>\n    ") : "") + "\n  </p>\n  <a href=\"/a\"><span><a href=\"/b\">b</a></span></a>\n  <button type=\"button\"><button type=\"button\">x</button></button>\n  <form><form></form></form>\n  <h2><h3>x</h3></h2>\n  <ul><li><li>x</li></li></ul>\n  <section><tr><td>x</td></tr></section>\n  <table>\n    <tbody><div>moved out</div></tbody>\n  </table>\n  <table><tr><td>x</td></tr></table>\n  <a href=\"/c\"><button type=\"button\">kept as written</button></a>\n</div>";
}
export { __cl_render as render }
