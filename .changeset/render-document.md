---
'clarusjs': patch
---

`renderDocument(name, props, { transform? })` from `clarusjs/views` renders a view as a whole HTML document, for an email (#2120): a doctype, its `<cl-head>` tags in the head, and the view's and its components' CSS in one `<style>` there, as Vite builds it. A view that is a document already keeps its own; one that isn't is wrapped. `transform` gets the document last (juice, to inline the CSS). A view that renders an island is refused. Each view's CSS is worked out only when it's first rendered as a document. The new Emails guide covers writing, rendering, inlining and sending one.
