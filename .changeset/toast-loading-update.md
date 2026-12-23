---
'@clarusjs/ui-primitives': minor
'@clarusjs/ui': minor
---

Toasts that load and change in place (#1257): `type: 'loading'` stays until it changes (its icon turns in `@clarusjs/ui`, still under reduced motion), `updateToast(id, changes)` changes a toast's message, type and action on the same element (focus kept) and starts its timer again, and `toast.promise(promise, { loading, success, error })` does that for a promise. `createToaster(name)` is a queue of its own, shown by `<toast-region toaster="name">`; the default region doesn't show it. `<toast-region>` takes a `loading` template slot. Calls that worked before work as they did.
