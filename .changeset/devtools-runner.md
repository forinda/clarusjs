---
'@clarusjs/devtools': minor
---

The endpoint runner and the request tracer (#1656). In the Routes tab, an endpoint gets a request form prefilled from its `defineHandler()` schemas. Send it to see the status, time, who answered, each step, the headers, the body, and a 400's issues listed by path. The last request is kept per endpoint, and **Copy as fetch** copies it as code. A new Requests tab lists the dev server's last requests, live, with who answered each one (`handle()`, a guard, a `load()`, an endpoint or the render) and each step's time. The element picker now names what is under the pointer as soon as it turns on.
