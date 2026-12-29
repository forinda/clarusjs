import { escape as __cl_escape, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, passed as __cl_passed } from 'clarusjs/runtime/server'
import __cl_asset0 from './fonts/brand.woff2?cl-preload'
import __cl_asset1 from '../hero.avif?cl-preload'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && ![].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <link-preload-asset> has no <slot /> for the content passed to it" : "[clarusjs] <link-preload-asset> has no slot \"" + __cl_k + '"');
  if (__cl_opts?.attach) throw new Error("[clarusjs] <link-preload-asset> has no <script>, so attach=\"" + __cl_opts.attach + '" does nothing');
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(__cl_props, []), ...__cl_opts?.marks };
  return "<cl-head>\n  <link rel=\"preload\" as=\"font\" type=\"font/woff2\" crossorigin" + __cl_attrHtml("href", (__cl_asset0)) + ">\n  <link rel=\"preload\" as=\"image\"" + __cl_attrHtml("href", (__cl_asset1)) + ">\n  <link rel=\"preload\" as=\"font\" href=\"/fonts/public.woff2\">\n  <link rel=\"stylesheet\" href=\"./not-a-preload.css\">\n</cl-head><p" + __cl_passedHtml(__cl_attrs, ["style","class"]) + __cl_attrHtml("style", (__cl_attrs.style)) + __cl_attrHtml("class", ["cl-c-link-preload-asset-hn7bf2", (__cl_class)].join("")) + ">x</p>";
}
export { __cl_render as render }
