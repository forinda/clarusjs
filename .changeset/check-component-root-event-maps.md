---
'clarusjs': patch
---

Type native events on component tags from the rendered native root's event map, so a video component supports `enterpictureinpicture` with a typed `PictureInPictureEvent`. Declared component events continue to take precedence.
