---
'clarusjs': patch
---

A child island's model follows its prop only when the parent passes a new value: a parent changing another prop (a switch's label) no longer resets an unbound or one-way bound model to its default (#833). The prop is compared by the value the parent sent, so an object prop it didn't change keeps the child's edit too.
