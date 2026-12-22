---
'clarusjs': patch
---

`clarusjs check` reports a `form()` `messages` key that names none of the form's fields, validity flags (`valueMissing`, `typeMismatch`…), `schema` or `step`, at the key, as a type error (`'customer.emial'` for `customer.email`) (#1758).
