---
'clarusjs': patch
---

Page data fixes (#1856 review):
- **Seeds:** a page's cache seeds apply before `invalidate()`, so a later invalidation stands. They are timed by the browser's clock as the page arrives; the block no longer carries the server's render time.
- **The loader and the block:**
  - A data block that isn't JSON, or holds a value that can't be decoded, is reported and leaves the page's islands attaching. The shape of its sent stores and seeds isn't checked: the server writes them.
  - An island that attaches later reads the table of the page it came with.
  - A fragment's sent stores are in place before its island modules run, and a fragment navigation superseded meanwhile hands over none of its data.
  - An island whose import failed, kept by the next page, retries with that page's props read through that page's table.
- **Table entries:** an entry is reused only while its object is unchanged; one changed after an island was given it gets a new entry. Every prop already in the table refers to its entry.
- **Sent stores:** they are encoded as one object (a key like `$cl` stays data), and a key the page didn't send starts from the initial value. A page data check that throws fails the render with a 500.
