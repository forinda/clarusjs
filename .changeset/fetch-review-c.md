---
"clarusjs": patch
---

A second keyed `resource()` given the same `initial` as the cached answer (another resource from the same page load) no longer discards a refetch already on its way. An `action()` call is registered before its function runs, so a function that disposes its island at once cancels it (no `pending`, result or callbacks), and an equal call made while it starts joins it.
