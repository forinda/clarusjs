---
'clarusjs': minor
---

An island's `@for` with `track` keeps the server's rows it still has when the list changed between the server render and attach (a live feed, a cached page, a list read from storage): rows are adopted by key, and only the rows that differ are added or removed, so their focus, scroll and state stay (#1753). Before, any difference in length removed every server row and rendered the list again.

**HTML contract change:** a keyed row's marker now carries its key, `<!--[r:KEY-->` (the key with `%`, `-` and `<>&"'` written `%XX`, so it can't end the comment or the element around it); rows of a `@for` without `track` keep `<!--[r-->`. Servers and browsers of different versions don't mix: rebuild both.
