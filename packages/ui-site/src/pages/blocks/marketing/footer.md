---
title: "Footer"
group: "Blocks"
order: 56
description: "Links, status and the small print at the bottom of every page."
layout: "/src/layouts/wide.tscl"
---

# Footer

<p class="td-lead">Links, status and the small print at the bottom of every page. Copy a version into <code>src/components/sections/footer/</code> with its <code>data.ts</code>, and the components it lists into <code>src/components/ui/</code>; put it in a page, then change <code>data.ts</code> to your words.</p>

## Columns

<block-view name="footer-columns">

<iframe src="/view/footer-columns" title="Footer, columns preview" loading="lazy" style="height: 380px"></iframe>

<<< ../../../registry/sections/footer/footer-columns.tscl

<<< ../../../registry/sections/footer/data.ts

</block-view>

<needs name="footer-columns" />

## Simple

<block-view name="footer-simple">

<iframe src="/view/footer-simple" title="Footer, simple preview" loading="lazy" style="height: 200px"></iframe>

<<< ../../../registry/sections/footer/footer-simple.tscl

<<< ../../../registry/sections/footer/data.ts

</block-view>

<needs name="footer-simple" />
