---
'@clarusjs/content': patch
---

The copy component in each code block gets the block's title, else its language, as `[label]` (#916), so each copy button can have its own accessible name. A copy component without a `label` prop gets it as an attribute on its root element.
