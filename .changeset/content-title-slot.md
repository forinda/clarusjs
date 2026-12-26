---
'@clarusjs/content': minor
---

`markdown({ titleSlot: 'title' })`: a page that starts with its `<h1>` puts it in the layout's slot of that name (`@slot('title') {…}`), so the layout can place things between the title and the rest of the page in reading order. Every layout a Markdown page uses must then render that slot, or the title is lost; a page without a layout keeps its h1 in place.
