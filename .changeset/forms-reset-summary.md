---
"clarusjs": patch
---

`clarusjs/forms`: `reset()` hides and empties the `[data-cl-summary]` a failed submit showed, and `changed(path)` compares values as `dirty` does, so a list toggled back to what it was is unchanged (#1930).
