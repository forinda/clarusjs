---
'clarusjs': patch
---

Page data fixes (#1856 review):
- **Seeds:** a page's cache seeds apply before `invalidate()`, so a later invalidation stands. They are timed by the browser's clock as the page arrives; the block no longer carries the server's render time.
- **The loader and the block:**
  - A data block that parses but has the wrong shape, or holds a value that can't be decoded, is reported and leaves the page's islands attaching.
  - An island that attaches later reads the table of the page it came with.
  - A fragment's sent stores are in place before its island modules load.
- **Table entries:** an entry is reused only while its object is unchanged; one changed after an island was given it gets a new entry.
- **Sent stores:** they are encoded as one object (a key like `$cl` stays data), and a key the page didn't send starts from the initial value. A page data check that throws fails the render with a 500.
