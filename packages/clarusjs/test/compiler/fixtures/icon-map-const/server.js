import { escape as __cl_escape, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, passed as __cl_passed } from 'clarusjs/runtime/server'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && ![].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <icon-map-const> has no <slot /> for the content passed to it" : "[clarusjs] <icon-map-const> has no slot \"" + __cl_k + '"');
  if (__cl_opts?.attach) throw new Error("[clarusjs] <icon-map-const> only declares, so attach=\"" + __cl_opts.attach + '" does nothing');
  const { kind } = __cl_props;
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(__cl_props, ["kind"]), ...__cl_opts?.marks };
  const ICONS = { launch: 'test:rocket', fav: 'test:star' }
  return "<span" + __cl_attrHtml("class", ["nav-icon cl-c-icon-map-const-eg6dh", (__cl_class)].join("")) + __cl_passedHtml(__cl_attrs, ["class","style"]) + __cl_attrHtml("style", (__cl_attrs.style)) + ">" + ((kind) === "launch" ? ("<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" data-icon=\"test:rocket\" aria-hidden=\"true\"><path d=\"M4 20 20 4\"/></svg>") : ((kind) === "fav" ? ("<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" data-icon=\"test:star\" aria-hidden=\"true\"><path d=\"M12 2 15 9\"/></svg>") : "")) + "</span>";
}
export { __cl_render as render }
