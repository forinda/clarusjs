---
'clarusjs': patch
---

`clarusjs check` types a native DOM event listened to on a component tag from the component's root element's event map: `(enterpictureinpicture)` on a component whose root is a `<video>` is a `PictureInPictureEvent`, and is no longer reported as not an event of it (#1737). An SVG root uses SVG's event map.
