import { escape as __cl_escape, island as __cl_island, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, blockHtml as __cl_blockHtml, passed as __cl_passed } from 'clarusjs/runtime/server'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && ![].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <icon-map> has no <slot /> for the content passed to it" : "[clarusjs] <icon-map> has no slot \"" + __cl_k + '"');
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(__cl_props, ["data-cl-persist"]), ...__cl_opts?.marks };
  let tab = ('launch')
  return __cl_island("icon-map", "/src/components/icon-map.tscl?import", { ...(__cl_opts?.class && { __cl_class: __cl_opts.class }) }, "<nav" + __cl_passedHtml(__cl_attrs, ["style","class"]) + __cl_attrHtml("style", (__cl_attrs.style)) + __cl_attrHtml("class", ["cl-c-icon-map-74dy87", (__cl_class)].join("")) + ">\n  " + __cl_blockHtml(0, ((tab) === "launch" || (tab) === "go" ? 0 : (tab) === "fav" ? 1 : -1), [() => "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" data-icon=\"test:rocket\" aria-hidden=\"true\" class=\"tab-icon\"><path d=\"M4 20 20 4\"/></svg>", () => "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"1em\" height=\"1em\" viewBox=\"0 0 24 24\" data-icon=\"test:star\" aria-hidden=\"true\" class=\"tab-icon\"><path d=\"M12 2 15 9\"/></svg>"]) + "\n  <button type=\"button\" data-cl-e=\"0\">Favourites</button>\n</nav>", { tab }, __cl_opts?.attach, __cl_opts?.paths, __cl_props["data-cl-persist"]);
}
export { __cl_render as render }
