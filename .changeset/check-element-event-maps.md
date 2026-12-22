---
'clarusjs': patch
---

`clarusjs check` types an element's events from that element's own event map (#832). `<video (enterpictureinpicture)>` gets a `PictureInPictureEvent`, `<audio (encrypted)>` a `MediaEncryptedEvent`, and `<body (hashchange)>` and `<svg (hashchange)>` a `HashChangeEvent`. Before, each was a `CustomEvent`. Other SVG elements use `SVGElementEventMap`. A name no map knows is still a `CustomEvent`.
