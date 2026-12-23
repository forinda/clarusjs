---
'clarusjs': minor
---

`defineHandler({ onFile })` reads a `multipart/form-data` body's files as they arrive (#1610): each goes to `onFile({ field, filename, type, stream })` before the rest is read, so a large upload is never held in memory. What it returns takes the file's place in the body the schema checks; a `Response` answers at once, with the rest unread. No new dependency. Experimental.
