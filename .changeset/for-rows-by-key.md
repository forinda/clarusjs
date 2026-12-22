---
'clarusjs': minor
---

An island's `@for` with `track` keeps the server's rows it still has when the list's length changed between the server render and attach (a live feed, a cached page, a list read from storage): rows are adopted by key (a list as long as the server's is adopted by position, as before), and only the rows that differ are added or removed, so their focus, scroll and state stay (#1753). Before, any difference in length removed every server row and rendered the list again.

**HTML contract change:** a keyed row's marker now carries its key, `<!--[r:KEY-->` (the key with `%`, `-`, `<>&"'`, CR and NUL written `%` and their hex code, so it can't end the comment or the element around it, and parses as written); rows of a `@for` without `track` keep `<!--[r-->`. Servers and browsers of different versions don't mix: rebuild both.
