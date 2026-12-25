---
'@clarusjs/deploy': minor
---

`@clarusjs/deploy/storage`: the `Files` interface (`app.files`) and its types (`FileInfo`, `ListPage`, `Body`, `ByteRange`), types only, for a store of your own that code written against `cpanelStorage()` uses unchanged (#1812). The docs' new "Files in a bucket" guide builds one on the AWS SDK. `Files` is still exported from `./cpanel` too.
