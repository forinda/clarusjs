---
"clarusjs": minor
---

`loadViews()` from `clarusjs/testing` registers the app's views in a test, so code that renders one by name (`render('emails/welcome')` from `clarusjs/views`) runs in Vitest (#2194). Without it, the error now names it; and `renderDocument()` warns when Vitest's default `css: false` leaves a view's CSS out.
