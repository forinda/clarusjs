---
'clarusjs': minor
---

`clarusjs serve` and `createListener()` check the `Host` header when the site has no address (no `--origin`, `$ORIGIN` or `site.url`): they serve `localhost`, IP addresses and the hosts in the new `allowedHosts` option (`--allowed-hosts`, `$ALLOWED_HOSTS`; Vite's `server.allowedHosts` rules), and answer other hosts with `403`. A deployment reached by a public hostname with no address set now needs `ORIGIN=https://your.site` (or `site.url`, recommended) or `allowedHosts`. With an address set, the `Host` header is not checked.
