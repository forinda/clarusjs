---
'clarusjs': patch
---

An island whose script declares a name that is also one of its `defProps()` props (`let method = state('')` beside `props.method`) now follows that prop when its parent island passes it a new value. Before, `props.method` kept its first value.
