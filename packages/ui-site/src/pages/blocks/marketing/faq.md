---
title: "FAQ"
group: "Blocks"
order: 55
description: "Questions people ask, with their answers."
layout: "/src/layouts/wide.tscl"
---

# FAQ

<p class="td-lead">Questions people ask, with their answers. Copy a version into <code>src/components/sections/faq/</code> with its <code>data.ts</code>, and the components it lists into <code>src/components/ui/</code>; put it in a page, then change <code>data.ts</code> to your words.</p>

## Accordion

<blockView name="faq-accordion">

<iframe src="/view/faq-accordion" title="FAQ, accordion preview" loading="lazy" style="height: 560px"></iframe>

<<< ../../../registry/sections/faq/faq-accordion.tscl

<<< ../../../registry/sections/faq/data.ts

<<< ../../../registry/accordion.tscl

<<< ../../../registry/grid-backdrop.tscl

<<< ../../../registry/grid-effect.tscl

<<< ../../../registry/grid-effect.ts

</blockView>

<needs name="faq-accordion" />

## Columns

<blockView name="faq-columns">

<iframe src="/view/faq-columns" title="FAQ, columns preview" loading="lazy" style="height: 640px"></iframe>

<<< ../../../registry/sections/faq/faq-columns.tscl

<<< ../../../registry/sections/faq/data.ts

<<< ../../../registry/grid-backdrop.tscl

<<< ../../../registry/grid-effect.tscl

<<< ../../../registry/grid-effect.ts

</blockView>

<needs name="faq-columns" />
