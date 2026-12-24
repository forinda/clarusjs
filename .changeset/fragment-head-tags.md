---
'clarusjs': minor
---

Fragment navigation keeps the head right (#849). A page's `index.frag.html` now carries its keyed head tags (`<meta>` by `name`, other than the viewport, or by `property`, and `<link rel="canonical">`), after its stylesheet links, and the navigator puts them in for the old page's. A description, canonical link or `og:*` tag no longer stays from the page before, and one the new page doesn't set goes; the site's viewport stays. This changes the fragment format, which is part of the HTML contract (`docs/architecture.md` §5). A `>` inside a quoted head attribute value (`content="A > B"`) no longer ends the tag when the server reads the head. A `<meta name="description">` whose text contains the word charset is no longer taken for the charset tag.
