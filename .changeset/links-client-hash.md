---
'clarusjs': minor
---

New `links.clientHash` option for the build's link check (#1558). It lists pages whose `#hash` is the page's own state or view (a share link, the tab it opens), as route patterns: `clientHash: ['/composer', '/gallery/*']`. Links to these pages are still checked, but their hashes no longer warn as missing anchors. Before, the only way out was `links.ignore`, which also skipped checking that the page exists, along with every path sharing the prefix.
