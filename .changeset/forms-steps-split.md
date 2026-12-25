---
'clarusjs': patch
---

`clarusjs/forms` without steps is 742 B smaller (5,228 B gzip): the multi-step code is its own module, loaded only by forms that have steps. The compiler imports it with an island whose template has `[engine]` and `data-cl-step`; steps from another component's template make the engine load it itself. Nothing changes in how forms are written.
