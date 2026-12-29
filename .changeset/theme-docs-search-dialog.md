---
'@clarusjs/theme-docs': minor
---

A new search dialog (#1984): results grouped under their page, the words typed marked in each heading and excerpt (which starts near the first match), a ↵ hint on the selected result, a clear button, the keys in a footer, and before typing the pages last opened from it (kept in `localStorage`; Delete or ✕ removes one, and a button under them clears them). On phones it fills the screen, with Cancel. The header button shows ⌘ K or Ctrl K by platform. New labels: `recentSearches`, `removeRecent`, `clearRecent`, `noRecent`, `noResultsHint`, `clearSearch`, `cancel`, `keySelect`, `keyMove`, `keyClose`, optional in `Labels`: a translation typed as `Labels` before them still compiles, with English for these. `search.js` exports `marks()`, `excerpt()` and `grouped()`.

Fixed: since the build writes each page twice (`<path>/index.html` and its `<path>.html` copy), the search index listed every section twice, and results showed each one twice. A page is indexed once now (`pageFiles()` in `vite.js`), which also halves the index.
