---
'@clarusjs/content': patch
---

A frontmatter value holding a colon YAML reads as a new key (`description: Voice: something`) fails with the page's line and how to write it: `put the value in quotes, description: "Voice: something"`. Other YAML errors lose the parser's own "at line 2, column 14", which counted from inside the frontmatter and contradicted the page's line in front of it.
