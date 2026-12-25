---
title: "View transitions demo, page two"
description: "The second page of the view transitions demo: the same card, wide."
head:
  - [meta, { name: robots, content: noindex }]
---

# View transitions demo, page two

<p class="td-lead">The card is the one from the first page: same name, new place and size. The browser animated between them.</p>

<vt-card size="large" />

[Back to the first page](/demos/view-transitions/one)

Nothing here is an `@if` or `@transition`: it's the browser's View Transition API, run by clarusjs's navigation on every page change. Back to [Animations](/guide/animations#page-changes-view-transitions).
