---
"clarusjs": patch
---

A `sameSite: 'none'` cookie carries `Secure` in dev too: browsers drop `SameSite=None` without it, and accept `Secure` on localhost (#2006).
