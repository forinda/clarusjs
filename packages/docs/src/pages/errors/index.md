---
title: "Error codes"
description: "Every clarusjs error code, CL0001 onwards: what each means, why, and a wrong and a right example."
---

# Error codes

<p class="td-lead">An error clarusjs reports can have a code, <code>CL</code> and four digits, that stays the same across versions while its message's wording may change. The template parser's errors have codes so far; the rest of the compiler's and the lint rules' follow. Each page says what happened, why the rule exists, and shows a wrong and a right example.</p>

Run `clarusjs explain CL0004` to read a page in the terminal, offline: the pages ship in the `clarusjs` package. `clarusjs check --json` gives a coded error's code as `id`, with its `url` here; a diagnostic without a code has neither.

## Template syntax (the parser)

| Code | Rule |
|---|---|
| [CL0001](/errors/CL0001) | Unknown or malformed directive |
| [CL0002](/errors/CL0002) | A name declared twice |
| [CL0003](/errors/CL0003) | One per component |
| [CL0004](/errors/CL0004) | A script is JavaScript or TypeScript |
| [CL0005](/errors/CL0005) | Lazy component imports |
| [CL0006](/errors/CL0006) | An @import without a name is a stylesheet |
| [CL0007](/errors/CL0007) | A bracket left open in a directive |
| [CL0008](/errors/CL0008) | A prop whose name can't be a variable |
| [CL0009](/errors/CL0009) | Attribute syntax |
| [CL0010](/errors/CL0010) | A binding needs a value |
| [CL0011](/errors/CL0011) | A block's ( … ) and { … } |
| [CL0012](/errors/CL0012) | An @await's @then and @catch |
| [CL0013](/errors/CL0013) | @transition wraps one block |
| [CL0014](/errors/CL0014) | The @for's item of list |
| [CL0015](/errors/CL0015) | The @for's let aliases |
| [CL0016](/errors/CL0016) | The @for's track clause |
| [CL0017](/errors/CL0017) | A branch follows its block |
| [CL0018](/errors/CL0018) | A @slot fill's name |
| [CL0019](/errors/CL0019) | Something isn't closed |
| [CL0020](/errors/CL0020) | A closing tag that closes nothing |
| [CL0021](/errors/CL0021) | Scripts that take static attributes only |
| [CL0022](/errors/CL0022) | JSON-LD is static JSON or one hole |
| [CL0023](/errors/CL0023) | A component script is at the top level |
| [CL0024](/errors/CL0024) | No holes in a component's style block |
| [CL0025](/errors/CL0025) | verbatim is a bare attribute of an HTML element |
| [CL0026](/errors/CL0026) | Names starting with __cl_ are reserved |
| [CL0027](/errors/CL0027) | An input named $attrs |
