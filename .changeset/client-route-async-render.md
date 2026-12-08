---
"clarusjs": patch
---

Client routes whose page renders asynchronously (an `@await` outside islands, or a child that awaits) now show the page instead of `[object Promise]`: the client router awaits the render before the swap.
