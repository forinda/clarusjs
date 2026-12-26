import { state, on as __cl_on, block as __cl_block, region as __cl_region, lazy as __cl_lazy, lazyBranch as __cl_lazyBranch, contextAt as __cl_cxAt, escape as __cl_escape, attrHtml as __cl_attrHtml, blockHtml as __cl_blockHtml, regionHtml as __cl_regionHtml } from 'clarusjs/runtime'
const __cl_render_HeroSection = __cl_lazy(() => import('./hero-section.tscl?render'))
const __cl_render_QuoteBlock = __cl_lazy(() => import('./quote-block.tscl?render'), true)

function __cl_attach(__cl_root, __cl_props = {}, __cl_state) {
  const __cl_class = __cl_props.__cl_class ? " " + __cl_props.__cl_class : "";
  const __cl_cx = __cl_props.__cl_cx;
  const __cl_own = __cl_cx;
  const kind = state(__cl_state && "kind" in __cl_state ? __cl_state.kind : 'hero')
  const n = state(__cl_state && "n" in __cl_state ? __cl_state.n : 1)

  __cl_on(__cl_root, 0, "click", ($event) => { kind.set(kind.get() === 'hero' ? 'quote' : 'hero') });
  __cl_block(__cl_root, 0, __cl_lazyBranch(() => (kind.get() === 'hero' ? 0 : kind.get() === 'quote' ? 1 : 2), [[__cl_render_HeroSection], [__cl_render_QuoteBlock], 0], 3), [
    { html: (__cl_at, __cl_cx = __cl_cxAt(__cl_at, __cl_root, __cl_own)) => " " + __cl_regionHtml(0, () => __cl_render_HeroSection({ v: n.get() }, undefined, { cx: __cl_cx })) + " ", wire: () => {
      __cl_region(__cl_root, 0, (__cl_cx) => __cl_render_HeroSection({ v: n.get() }, undefined, { cx: __cl_cx }), () => {}, __cl_cx);
    } },
    { html: (__cl_at, __cl_cx = __cl_cxAt(__cl_at, __cl_root, __cl_own)) => " " + __cl_render_QuoteBlock({  }, undefined, { cx: __cl_cx }) + " ", wire: () => {} },
    { html: () => " <p>none</p> ", wire: () => {} },
    { html: () => " <p class=\"wait\">Loading…</p> ", wire: () => {} },
  ]);
}
export { __cl_attach as attach }
