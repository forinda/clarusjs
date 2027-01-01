---
'clarusjs': minor
---

`schema()` from `clarusjs/seo` (experimental): structured data of any schema.org type, built a field at a time. `schema('Event').set('name', 'Launch').date('startDate', when).url('url', link).person('performer', 'Ada')`, with each field checked as the typed helpers check theirs (absolute URLs, real dates, people), other builders nested without their `@context`, and `undefined` values left out. It's JSON as it is, for `head.jsonLd` or a JSON-LD `{{ }}` hole; `build()` gives the typed object. `schema(type, fields)` starts from fields.
