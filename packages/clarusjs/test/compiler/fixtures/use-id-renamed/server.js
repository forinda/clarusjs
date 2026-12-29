import { escape as __cl_escape, island as __cl_island, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, passed as __cl_passed } from 'clarusjs/runtime/server'
import { useId as uid } from 'clarusjs/runtime'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && ![].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <use-id-renamed> has no <slot /> for the content passed to it" : "[clarusjs] <use-id-renamed> has no slot \"" + __cl_k + '"');
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(__cl_props, ["data-cl-persist"]), ...__cl_opts?.marks };
  const id = uid(), label = 'More'
  let hint = uid()
  let open = (false)
  return __cl_island("use-id-renamed", "/src/components/use-id-renamed.tscl?import", { ...(__cl_opts?.class && { __cl_class: __cl_opts.class }) }, "<div" + __cl_passedHtml(__cl_attrs, ["style","class"]) + __cl_attrHtml("style", (__cl_attrs.style)) + __cl_attrHtml("class", ["cl-c-use-id-renamed-1uznrd", (__cl_class)].join("")) + ">\n  <button" + __cl_attrHtml("aria-controls", (id)) + __cl_attrHtml("aria-describedby", (hint)) + " data-cl-a=\"0\" data-cl-e=\"0\">Details</button>\n  <p" + __cl_attrHtml("id", (hint)) + " data-cl-a=\"1\">" + "<!--[0-->" + __cl_escape(label) + "<!--]-->" + " below</p>\n  <div" + __cl_attrHtml("id", (id)) + __cl_attrHtml("hidden", (!open)) + " data-cl-a=\"2\">Panel</div>\n</div>", { open, id, hint }, __cl_opts?.attach, __cl_opts?.paths, __cl_props["data-cl-persist"]);
}
export { __cl_render as render }
