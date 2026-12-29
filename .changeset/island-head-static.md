---
"clarusjs": patch
---

An interactive component's `<cl-head>` renders once, as the server moves it into `<head>`: a bound attribute in it (`<meta [content]="desc">`) gets its value without an update marker that the island would look for and not find (#1955).
