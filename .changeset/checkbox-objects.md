---
"clarusjs": patch
---

A checkbox list bound with `[(value)]` to object values compares them by value, not identity: a box the server checked no longer unchecks itself when its island attaches (state and props are decoded apart), unchecking removes the equal object, and the element gets no `value="[object Object]"` (#1906).
