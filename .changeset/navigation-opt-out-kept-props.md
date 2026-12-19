---
'clarusjs': minor
---

Fragment navigation and client routes:

- A link marked `data-cl-reload` or `rel="external"`, and a link to a file (an extension other than `.html`: `/feed.xml`, `/a.pdf`), load as the browser loads them. Before, each was asked for its fragment first, a wasted request before the real load (#904).
- An island kept across a swap (`data-cl-persist`, or inside a kept element) takes the props the new page rendered it with, in place, its state kept. Before, it kept the first page's props, so a layout's `<badge data-cl-persist [label]="title">` showed the first page's title on every page (#903).
