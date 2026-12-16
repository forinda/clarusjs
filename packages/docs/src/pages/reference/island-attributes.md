---
title: "HTML attributes"
group: "Templates"
order: 2
description: "Attributes you can put on an interactive component tag, the island element's, and the data-cl- attributes you can read or set: data-cl-ready, data-cl-error, data-cl-swap, data-cl-persist, data-cl-navigating."
---

# HTML attributes

## On a component tag

| Attribute | Values | Default |
|---|---|---|
| `[input]="expr"` | any expression |  |
| `attach` | `load`, `idle`, `visible`, `interaction` | `load` |

## On the island element

The server wraps each island in `<cl-island>`. You don't write these; they are listed so the HTML is easy to read.

| Attribute | Meaning |
|---|---|
| `c` | component name |
| `src` | URL of its code |
| `p` | its props |
| `s` | its state when the server rendered it |
| `a` | when to attach, if not on load |
| `data-cl-ready` | set once it has attached |
| `data-cl-error` | set when its attach threw (the error is in the console); it isn't tried again |

Wait for `data-cl-ready` in a browser test before clicking (see [Testing](/guide/testing)), and fail on `cl-island[data-cl-error]` to catch an island that broke. In CSS, `cl-island[data-cl-error]` can show that a widget didn't load.

## On the page

Attributes you write, or read in CSS, that clarusjs acts on. The rest of the `data-cl-` attributes in the HTML are markers for the runtime (listed in the [architecture notes](https://github.com/forinda/clarusjs/blob/main/docs/architecture.md)): don't write or style them.

| Attribute | On | Set by | What for |
|---|---|---|---|
| `data-cl-swap` | one element, often `<main>` | you | the region [fragment navigation](/guide/fragment-navigation#choosing-whats-swapped) swaps; without one, the whole `<body>` |
| `data-cl-persist="key"` | any element | you | kept across swaps, state and islands included, in place of the new page's element with the same key ([Keeping elements](/guide/fragment-navigation#keeping-elements)) |
| `data-cl-navigating` | `<html>` | clarusjs | while a navigation clarusjs runs is underway: `"guarding"`, `"loading"` or `"swapping"`, for a progress bar in CSS alone ([Navigation](/guide/navigation)) |
| `data-cl-ready`, `data-cl-error` | `<cl-island>` | clarusjs | see [above](#on-the-island-element) |
