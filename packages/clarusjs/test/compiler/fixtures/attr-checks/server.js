import { escape as __cl_escape, island as __cl_island, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, styleValue as __cl_styleValue, passed as __cl_passed, shipAttrs as __cl_shipAttrs } from 'clarusjs/runtime/server'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && ![].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <attr-checks> has no <slot /> for the content passed to it" : "[clarusjs] <attr-checks> has no slot \"" + __cl_k + '"');
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(__cl_props, ["data-cl-persist"]), ...__cl_opts?.marks };
  let open = (Math.random() > 1)
  let user = ({ name: 'a' })
  return __cl_island("attr-checks", "/src/components/attr-checks.tscl?import", { ...(__cl_opts?.class && { __cl_class: __cl_opts.class }), ...__cl_shipAttrs(__cl_attrs, ["aria-expanded","aria-live"]) }, "<div" + ("role" in __cl_attrs ? "" : " role=\"buton\"") + __cl_attrHtml("aria-expanded", (("aria-expanded" in __cl_attrs ? __cl_attrs["aria-expanded"] : (open)))) + __cl_attrHtml("aria-live", (("aria-live" in __cl_attrs ? __cl_attrs["aria-live"] : (open)))) + ("aria-lable" in __cl_attrs ? "" : " aria-lable=\"Menu\"") + __cl_passedHtml(__cl_attrs, ["aria-expanded","aria-live","style","class"]) + __cl_attrHtml("style", (__cl_attrs.style)) + __cl_attrHtml("class", ["cl-c-attr-checks-jxxg72", (__cl_class)].join("")) + " data-cl-a=\"0\">\n  <p" + __cl_attrHtml("title", ["by ", (user)].join("")) + __cl_attrHtml("class", ["note ", (open && 'open')].filter((__cl_v) => __cl_v !== false).join("")) + " tabindx=\"0\"" + __cl_attrHtml("style", (__cl_styleValue([{ "colr": ('red') }, { "--hue": (1) }]))) + " data-cl-a=\"1\">x</p>\n  <span className=\"a\" data-cl-e=\"0\">y</span>\n</div>", { open, user }, __cl_opts?.attach, __cl_opts?.paths, __cl_props["data-cl-persist"]);
}
export { __cl_render as render }
