---
title: "Search"
group: "Theme"
order: 3
description: "Full-text search over the built pages, in the browser: Ctrl/\u2318K, with no service to run."
---

# Search

<p class="td-lead">The theme searches your built pages in the browser, from an index written at build time.</p>

Set `search: true` in the config, and keep `themeDocs()` in `vite.config.ts`: after the build it reads every built page and writes a search index next to them, in `dist/client/search/`.

- **Sections:** each page is split at its headings (h1 to h3 with an id), so a result links to the part of the page that matches. The theme's own parts (crumb, contents, footer) aren't indexed. Pages with `noindex`, or with `data-search="false"` in their content, are left out.
- **Small files, loaded on demand:** words are grouped by their first two letters (`t-is.json`), sections in chunks of 64 (`s-0.json`). A query fetches one word file per word it has and the sections of its best results, never the whole index.
- **Ranking:** every word must match, the last one as a prefix, so results come while typing. A word in a heading counts more than one in the page's title, which counts more than one in the text, and a word repeated all over a long page counts no more than three uses.
- **Words** {since=0.19.0}: a plural finds its singular (`islands` finds `island`, `stories` finds `story`). Common English words (`the`, `and`, `with`…) aren't indexed and a query skips them, which keeps the index smaller, except as the last word, still being typed (`the` may become `theme`).
- **The dialog:** the header button, <kbd>Ctrl</kbd>/<kbd>⌘</kbd> <kbd>K</kbd> or <kbd>/</kbd> open it. It's a native modal `<dialog>`: focus stays inside, <kbd>Escape</kbd> closes it, and focus goes back. Arrow keys move through the results, <kbd>Enter</kbd> opens one, and the number of results is announced.
- **Results** {since=0.20.0}: grouped under their page, in ranking order (a page where its best section ranks), the words typed marked in each heading and excerpt; the excerpt starts near the first match. The footer shows the keys (not on touch screens), and on phones the dialog fills the screen, with Cancel.
- **Recent searches** {since=0.20.0}: before typing, the pages last opened from the dialog (six at most), kept in the browser's `localStorage` under `td-search-recent` (the address, page and heading only). <kbd>Delete</kbd> on an empty field removes the selected one, as does its ✕. With storage off, nothing is kept and search works the same.

`themeDocs({ search: false })` skips the index.
