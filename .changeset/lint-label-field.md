---
"clarusjs": patch
---

The `label-field` lint rule follows HTML's labelable elements: a `<button>` or a custom element inside a `<label>` names it (they were reported), while a hidden input, an empty `for=""` and a field inside a `<template>` don't (they passed) (#2211).
