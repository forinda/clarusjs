---
'@clarusjs/deploy': patch
---

`cpanelStorage()` / disk storage: an upload refused for its size (or failing midway) no longer leaves its temporary file behind on Windows. The file is closed before it is deleted.
