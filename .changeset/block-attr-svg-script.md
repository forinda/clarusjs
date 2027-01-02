---
"clarusjs": patch
---

A block keyword written as an attribute (`<p @transition="fade">`, `<li @for="…">`) is a located error (CL0001) that shows the block form, instead of being written into the HTML as is (#2212). A `<script>` inside an `<svg>` is SVG content, written where it stands as `<script inline>` is, instead of the error "must be at the top level" (#2221).
