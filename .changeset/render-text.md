---
'clarusjs': minor
---

`renderText(name, props)` from `clarusjs/views` renders a view as plain text, for the text part of an email beside `renderDocument()`'s HTML (#2120). Blocks become paragraphs, headings are underlined, list items are marked, a link's address follows its text, an image gives its alt, and the head, styles and scripts are left out.
