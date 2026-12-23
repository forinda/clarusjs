---
'clarusjs': minor
---

`defineHandler({ files })` reads a `multipart/form-data` body's files as they arrive (#1610): each file goes to its field's handler (`files: { video({ filename, type, stream }) { … } }`) before the rest is read, so a large upload is never held in memory. What the handler returns takes the file's place in the body the schema checks; a `Response` answers at once, with the rest unread. Only a handler fills a file field: text at or under its name, a file for another field, or a body that isn't multipart is refused. Text fields have a 1 MB cap of their own and a body at most 1,000 parts. No new dependency. Experimental.
