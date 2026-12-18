---
'clarusjs': minor
---

`clarusjs({ csrf: { trustedOrigins: ['https://app.example.com'] } })` lets other origins of yours write to the site's endpoints; an entry that isn't an exact origin is an error when the server starts. An endpoint that takes writes from anywhere (a webhook) exports `csrf = false` to skip the cross-site check.
