---
'clarusjs': minor
---

The build manifest and `clarusjs explain` say more about routes (#1649):

- An endpoint lists the `+guard.ts` files that run for it, as a page does.
- A server route records the components it may ship as islands, in the new `RouteInfo.mayShip`. `explain` lists them ("may ship src/components/counter.tscl") in place of "decided per request". A server route's islands are still picked per request; this is the most it can ship.
