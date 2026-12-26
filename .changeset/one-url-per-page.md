---
'clarusjs': minor
---

One URL per page, for search engines. `clarusjs serve` and `vite preview` used to answer a page both with and without a trailing slash. Now the slash form gets a 301 to the form without, keeping the query. That is the form the canonical link, the sitemap and links already use. The site's root keeps its slash, and a write (POST and other methods) is never redirected. `serve` also redirects server routes; `vite preview` redirects built pages only.

Every build now writes each page as `<path>.html` too, beside `<path>/index.html`, with or without a host plugin. A static host that serves a folder's `index.html` at `/path/` and redirects `/path` to it (Netlify, Cloudflare Pages, GitHub Pages) then serves `/path` itself and redirects `/path/` there, matching the canonical link. A plugin's `writeFlatPages()` in the pages step asks for what every build already does.
