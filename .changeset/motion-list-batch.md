---
'clarusjs': patch
---

`@transition` around a long `@for` no longer freezes the page (#912). Each moving, entering or leaving row asked the browser for its own animations, which costs more the more animations run, so reversing a few hundred rows blocked the page for seconds. The running animations are now read once for all the rows waiting together, the move measures every row before moving any, and leaving rows share one layout pass.
