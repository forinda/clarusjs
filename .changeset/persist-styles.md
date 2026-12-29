---
"clarusjs": patch
---

A `data-cl-persist` element kept into a page whose spot is empty keeps its components' styles: the old page's component sheets stay on while a kept element holds a component the new page doesn't render, instead of going off with the old page (#1969).
