---
"clarusjs": patch
---

The `attribute-name` lint rule reports an attribute HTML gives only to other elements when it's written on a plain element, where it means nothing (`<div href>`, `<span download>`, `<div colspan disabled checked>`), naming the elements it belongs to. An `on…` name passes only when it's an event handler (`onclick`, and window's on `<body>`): `one`, `only` and `onion` were let through (#2220).
