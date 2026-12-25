---
title: "Offline demo"
description: "Two pages a service worker saves for offline: go offline, follow the link, reload."
head:
  - [meta, { name: robots, content: noindex }]
---

# Offline demo

<p class="td-lead">A service worker saves this page and the next one when it installs. Turn the network off (your browser's developer tools, or flight mode), follow the link, and reload: both pages still open.</p>

<offline-status />

[Next page: a counter, offline too](/demos/offline/two)

Only the pages under `/demos/offline/` are saved; the rest of this site needs the network. See [Offline and installable](/guide/offline).
