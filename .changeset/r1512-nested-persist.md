---
"clarusjs": patch
---

Fragment navigation: a `data-cl-persist` element inside another one that is kept moves in with it, instead of being taken out of it (lost from the page, or an error where the browser has `moveBefore`) (#903, #1512 review).
