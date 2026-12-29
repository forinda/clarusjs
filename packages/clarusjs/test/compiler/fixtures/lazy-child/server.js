import { escape as __cl_escape, island as __cl_island, attr as __cl_attrHtml, passedHtml as __cl_passedHtml, blockHtml as __cl_blockHtml, regionHtml as __cl_regionHtml, sync as __cl_sync, passed as __cl_passed, depth as __cl_depth } from 'clarusjs/runtime/server'
import { render as __cl_render_HeroSection } from './hero-section.tscl'
import { render as __cl_render_QuoteBlock } from './quote-block.tscl'

function __cl_render(__cl_props = {}, __cl_slots, __cl_opts) {
  for (const __cl_k in __cl_slots) if (({}).hasOwnProperty.call(__cl_slots, __cl_k) && ![].includes(__cl_k)) throw new Error(__cl_k === "default" ? "[clarusjs] <lazy-child> has no <slot /> for the content passed to it" : "[clarusjs] <lazy-child> has no slot \"" + __cl_k + '"');
  const __cl_class = __cl_opts?.class ? " " + __cl_opts.class : "";
  const __cl_attrs = { ...!__cl_opts?.l && __cl_passed(__cl_props, ["data-cl-persist"]), ...__cl_opts?.marks };
  const __cl_cx = __cl_opts?.cx;
  const __cl_d = __cl_depth(__cl_opts, "lazy-child");
  let kind = ('hero')
  let n = (1)
  return __cl_island("lazy-child", "/src/components/lazy-child.tscl?import", { ...(__cl_opts?.class && { __cl_class: __cl_opts.class }) }, "<section" + __cl_passedHtml(__cl_attrs, ["style","class"]) + __cl_attrHtml("style", (__cl_attrs.style)) + __cl_attrHtml("class", ["cl-c-lazy-child-1s3st86", (__cl_class)].join("")) + ">\n  " + __cl_blockHtml(0, (kind === 'hero' ? 0 : kind === 'quote' ? 1 : 2), [() => " " + __cl_regionHtml(0, () => __cl_sync(__cl_render_HeroSection({ v: n }, undefined, { cx: __cl_cx, d: __cl_d }), "HeroSection", "lazy-child")) + " ", () => " " + __cl_sync(__cl_render_QuoteBlock({  }, undefined, { cx: __cl_cx, d: __cl_d }), "QuoteBlock", "lazy-child") + " ", () => " <p>none</p> "]) + "\n  <button type=\"button\" data-cl-e=\"0\">switch</button>\n</section>", { kind, n }, __cl_opts?.attach, __cl_opts?.paths, __cl_props["data-cl-persist"]);
}
export { __cl_render as render }
