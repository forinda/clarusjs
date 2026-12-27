---
'@clarusjs/theme-docs': minor
---

The prose measure on docs pages is a token: `--content-measure` (70ch by default), the one lessons already read (68ch there). Set it on `:root` to make paragraphs, lists and quotes shorter or longer on both, up to their column (`--td-content-width`: raise it too for lines longer than that); code, tables and demos keep the column's width (#916).
