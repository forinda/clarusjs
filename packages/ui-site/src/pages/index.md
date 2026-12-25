---
title: "clarusjs ui"
description: "Accessible, server-rendered components for clarusjs: copy a file, own it, and theme it with --ui- tokens."
---

<landing-hero />

<landing-playground />

## Copy it, use it

<div class="landing-pair">

```tscl [src/pages/index.tscl]
@import uiButton from '~/components/ui/button.tscl'
@import uiBadge from '~/components/ui/badge.tscl'

<ui-button>Save</ui-button>
<ui-button variant="outline">Preview</ui-button>
<ui-badge variant="success">Live</ui-badge>
```

<div class="landing-result"><button-demo /></div>

</div>

<landing-features />

## Start

<p class="landing-start">Copy <a href="/components"><code>theme.css</code> and a component</a>, or a whole page from <a href="/blocks">the blocks</a>.</p>
