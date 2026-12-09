---
'@clarusjs/ui': patch
---

`--ui-subtle` (and so `--ui-secondary`, `--ui-muted-bg` and every neutral hover) mixes the text colour into `--ui-raised` instead of `--ui-bg`. Light is unchanged (raised is the background there). In dark a sidebar link's hover was invisible on the raised sidebar (1.00:1); it is now 1.14:1 there and 1.27:1 on the background.
