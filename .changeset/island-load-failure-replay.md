---
'clarusjs': patch
---

A click or form submit on an island whose code fails to load is no longer lost (#923). The loader holds back clicks and submits until an island is ready; when its chunk fails to load (deleted by a deploy, first needed offline) or its attach throws, they now happen as they would without the island: a link is followed, a form is posted.
