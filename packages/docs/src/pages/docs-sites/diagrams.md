---
title: "Diagrams"
group: "Writing"
order: 6
description: "Mermaid diagrams in Markdown: flowcharts, sequence and state diagrams, drawn when they scroll into view."
---

# Diagrams

<p class="td-lead">A <code>```mermaid</code> block is a diagram, drawn in the browser when it scrolls into view.</p>

A ` ```mermaid ` block becomes a [Mermaid](https://mermaid.js.org) diagram with the `mermaid` option and theme-docs' diagram component. Install `mermaid` beside the theme:

```sh
pnpm add mermaid
```

```ts [vite.config.ts]
markdown({ mermaid: { tag: 'diagram', from: '@clarusjs/theme-docs/mermaid.tscl' } })
```

Each diagram is drawn in the browser when it scrolls into view, in the page's light or dark theme, and again when the theme changes. Mermaid loads only on pages that have one, and the page shows the diagram's source until then, or if it can't be drawn (without JavaScript, too). How a page becomes HTML:

```mermaid
flowchart LR
  md[page.md] -->|"@clarusjs/content"| tscl[.tscl]
  tscl -->|compile| server[server module]
  tscl -->|compile| client[island modules]
  server --> html[HTML]
  client --> html
```

## A request, as a sequence diagram

What happens when a reader opens a [server route](/guide/rendering-modes): who calls whom, in order. A sequence diagram says it in fewer words than a paragraph, and stays right when a step is renamed in a review.

````md
```mermaid
sequenceDiagram
  participant B as Browser
  participant H as Handler
  participant L as load()
  B->>H: GET /account
  H->>L: request, params
  L-->>H: data
  H-->>B: HTML (islands with their props)
  B->>B: attach islands
```
````

```mermaid
sequenceDiagram
  participant B as Browser
  participant H as Handler
  participant L as load()
  B->>H: GET /account
  H->>L: request, params
  L-->>H: data
  H-->>B: HTML (islands with their props)
  B->>B: attach islands
```

## An @await block, as a state diagram

The states a value goes through, and what moves it between them:

```mermaid
stateDiagram-v2
  [*] --> pending
  pending --> then: resolved
  pending --> catch: rejected
  then --> [*]
  catch --> [*]
```

- **Dark mode:** each diagram is drawn in the page's theme and again when the reader switches it. Leave colours to the theme: a `classDef` or `style` with fixed colours is the same in both themes, so one of them may be unreadable.
- **A name:** screen readers announce a diagram by its `accTitle` (and `accDescr` for more), or by its labels when it has none {since=0.17.0}.
- **Variants:** `flowchart` for steps and choices, `sequenceDiagram` for calls in order, `stateDiagram-v2` for states, `erDiagram` for data. A diagram wider than a phone scrolls sideways rather than shrinking its text.

## When a diagram beats an image

- **A diagram:** when it's about the code, and will change with it. Its source is text in the page: a review shows what changed, search finds its labels, screen readers read them, and it follows the theme. There's no file to redraw.
- **An image:** for a screenshot, an illustration, or a layout where the position of things is the point is the point. An image costs no JavaScript; a page with a diagram loads Mermaid, a large script: for a flowchart, about 36 files and 180 KB compressed (470 KB uncompressed) with Mermaid 13, once per page, and only when a diagram is about to show.
- **Neither:** a list or a table, when the relationships are a line each. The page above (`page.md` → `.tscl` → …) could be a sentence; it's a diagram because it branches.

Without the option, a ` ```mermaid ` block is code like any other, so a page can still show Mermaid's syntax: write it as ` ```text `, or turn the option off. Your own component works too: it gets `<pre class="mermaid">` with the source as its sibling, inside `.mermaid-diagram`.
