---
'clarusjs': minor
---

A route folder's `./$types` also exports `LoadContext` and `RequestHandler` with the route's params: `load = ({ params }: LoadContext) => …` and `GET: RequestHandler = ({ params }) => …` type `params` with the route's own, without a cast. `LoadContext`, `GuardContext` and `RequestHandler` from `clarusjs/server` take the params as an optional type argument (`GuardContext<{ id: string }>`), which defaults to what they had.
