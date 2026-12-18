---
title: "Version badges"
group: "Versions"
order: 2
description: "Mark when a feature came, changed or goes: {since=\u2026}, {deprecated=\u2026} and {removed=\u2026} on headings."
---

# Version badges {since=0.5.0}

<p class="td-lead">A badge beside a heading says which release a feature came in, or when it was deprecated and removed.</p>

Say when a feature came, and when it goes, with `{since=…}`, `{deprecated=…}` and `{removed=…}` after a heading, in a table cell or in text. Each becomes a small badge; it isn't part of the heading's `id` or of the page's contents.

```md
### Fragments {since=0.16.0}
### The old API {deprecated=0.17.0 removed=0.18.0}

| Syntax | What it does |
|---|---|
| `@extends input` {since=0.16.0} | the component stands for that element |
```

The badge is `<span class="version" data-version="since">Since 0.16.0</span>` (`deprecated` and `removed` read "Deprecated in 0.17.0, removed in 0.18.0" and "Removed in 0.18.0"); the docs theme styles it. Only `major.minor.patch` versions count: anything else in braces stays text.
