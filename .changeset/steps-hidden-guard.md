---
'clarusjs': patch
---

A multistep form's hidden steps stay hidden under the page's own styles (#2146). A rule like `fieldset { display: grid }` beat the browser's `[hidden] { display: none }` and showed every step at once. `clarusjs/forms` now adds `[data-cl-step][hidden] { display: none !important }` to the document once, from the first form with steps. Pages without steps load nothing new.
