---
'clarusjs': patch
---

A WebSocket upgrade an endpoint returns (a `101`, or Cloudflare's `WebSocketPair` answer carrying `webSocket`) is sent as it is: it was copied on its way out when the endpoint set a cookie or the answer was private, and on Cloudflare always (the adapter's `_headers` step), which lost its socket. Cookies and `_headers` rules are now written on its own headers, and an upgrade from another site is refused as a cross-site write is (#2162).
