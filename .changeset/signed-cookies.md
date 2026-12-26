---
'clarusjs': minor
---

Signed cookies: `cookies.set(name, value, { signed: true })` writes the value with an HMAC-SHA256 signature, keyed by the `COOKIE_SECRET` environment variable, and `cookies.get(name, { signed: true })` gives it back only if the signature verifies. A changed value, one copied from another cookie, or one signed with a secret no longer listed reads as `undefined`. `COOKIE_SECRET` takes secrets separated by commas for rotation: the first signs, all verify. Each needs at least 32 characters; signing without one is an error naming the variable. Signatures use Web Crypto, so this works on every host.
