---
'@clarusjs/content': minor
'@clarusjs/theme-docs': minor
---

`::: steps` around a numbered list and `::: file-tree` around a bulleted list (an item with a list of its own is a folder; the tree is named "Files", or by its title). `@clarusjs/content` writes plain HTML for them, never through the site's `container` component, and the docs theme styles them: numbered steps on a joining line, and a tree with folder and file glyphs. No JavaScript (#914).
