---
title: "Error codes"
description: "Every clarusjs error code, CL0001 onwards: what each means, why, and a wrong and a right example."
---

# Error codes

<p class="td-lead">An error clarusjs reports can have a code, <code>CL</code> and four digits, that stays the same across versions while its message's wording may change. The template parser's errors, the compiler's checks, the errors and warnings from a component's script and styles, and the lint rules have codes. Each page says what happened, why the rule exists, and shows a wrong and a right example.</p>

Run `clarusjs explain CL0004` to read a page in the terminal, offline: the pages ship in the `clarusjs` package. `clarusjs check --json` gives a coded error's code as `id`, with its `url` here; a diagnostic without a code has neither. `vite build` and the dev server put the same line under a coded error or warning. A compile error in a `.tscl` file also shows the source line it points at; a warning, an error from a page source (such as Markdown), and one found while the build looks for islands have the line without the source. The MCP server's `check` names the page under each coded error, and its `explain` tool takes a code (`code: "CL0004"`) and returns the page; editors show the code as a link to it. For agents, see [Fixing what check reports](/guide/ai-coding#fixing-what-check-reports).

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

## Components and templates (the compiler)

The compiler's warnings have codes too: the compiler gives them, and the build prints them, but the component still builds. Those from the script analysis and the styles are listed below with their errors.

| Code | Rule |
|---|---|
| [CL0028](/errors/CL0028) | Browser work needs an island |
| [CL0029](/errors/CL0029) | Server-only work in an island |
| [CL0030](/errors/CL0030) | A two-way binding writes to a variable or path |
| [CL0031](/errors/CL0031) | Which elements bind two ways |
| [CL0032](/errors/CL0032) | Writing to what the component doesn't own |
| [CL0033](/errors/CL0033) | Blocks and holes inside raw-text elements |
| [CL0034](/errors/CL0034) | Where a slot fill goes |
| [CL0035](/errors/CL0035) | Slots inside an island |
| [CL0036](/errors/CL0036) | A slot element's attributes |
| [CL0037](/errors/CL0037) | A placeholder needs a lazy child |
| [CL0038](/errors/CL0038) | A list's rows need a key |
| [CL0039](/errors/CL0039) | Lazy components in an island's blocks |
| [CL0040](/errors/CL0040) | Element names are lowercase |
| [CL0041](/errors/CL0041) | Table parts in an island |
| [CL0042](/errors/CL0042) | What a component tag takes |
| [CL0043](/errors/CL0043) | Spreading attributes |
| [CL0044](/errors/CL0044) | Attributes that can't come from data |
| [CL0045](/errors/CL0045) | lens() takes a store |
| [CL0046](/errors/CL0046) | Head tags inside an island's block |
| [CL0047](/errors/CL0047) | A layout's slots and fills |
| [CL0048](/errors/CL0048) | Islands and layouts |
| [CL0049](/errors/CL0049) | A component has one root element |
| [CL0050](/errors/CL0050) | A renamed script function |
| [CL0051](/errors/CL0051) | A prop named like an attribute |
| [CL0052](/errors/CL0052) | Scoped styles around the html element |
| [CL0053](/errors/CL0053) | @extends and the element it stands for |
| [CL0054](/errors/CL0054) | The fragment element |
| [CL0055](/errors/CL0055) | How an icon is written |
| [CL0056](/errors/CL0056) | An icon that can't be found |
| [CL0057](/errors/CL0057) | A component tag that could be two components |
| [CL0058](/errors/CL0058) | Event names and modifiers |
| [CL0069](/errors/CL0069) | An inner loop's $index on an outer list |

## Scripts (the script analysis)

| Code | Rule |
|---|---|
| [CL0059](/errors/CL0059) | A script that doesn't parse |
| [CL0060](/errors/CL0060) | An expression or event handler that doesn't parse |
| [CL0061](/errors/CL0061) | TypeScript in a JavaScript script |
| [CL0062](/errors/CL0062) | TypeScript that needs generated code |
| [CL0063](/errors/CL0063) | A type assertion in angle brackets |
| [CL0064](/errors/CL0064) | A component script exports types only |
| [CL0065](/errors/CL0065) | Top-level await in an island's script |
| [CL0066](/errors/CL0066) | How state is read and written |
| [CL0067](/errors/CL0067) | provide() is for context |
| [CL0068](/errors/CL0068) | Names the compiler gives a meaning |
| [CL0070](/errors/CL0070) | Where and how a declaration is written |
| [CL0071](/errors/CL0071) | A declaration's type is read from this script |
| [CL0072](/errors/CL0072) | defProps()'s defaults and destructuring |
| [CL0073](/errors/CL0073) | defModel()'s get and set |
| [CL0074](/errors/CL0074) | defContext() reads through a typed key |
| [CL0079](/errors/CL0079) | A change the page doesn't see |

## Styles

| Code | Rule |
|---|---|
| [CL0075](/errors/CL0075) | A style block's attributes |
| [CL0076](/errors/CL0076) | CSS that doesn't parse |
| [CL0077](/errors/CL0077) | @import in a scoped style block |
| [CL0078](/errors/CL0078) | Scoped rules match the component's own elements |

## Lint rules

Each built-in [lint rule](/guide/lint#rules) has a code beside its name, which stays what lint levels and ignore comments use. `one-root` and `deprecated-factory` have the codes of the compile errors that enforce the same rules, [CL0049](/errors/CL0049) and [CL0050](/errors/CL0050).

| Code | Rule |
|---|---|
| [CL0080](/errors/CL0080) | An input the component never reads |
| [CL0081](/errors/CL0081) | A variant's values and its style rules |
| [CL0082](/errors/CL0082) | An import that's never used |
| [CL0083](/errors/CL0083) | An image's alt text |
| [CL0084](/errors/CL0084) | A label names its field |
| [CL0085](/errors/CL0085) | A control has an accessible name |
| [CL0086](/errors/CL0086) | Component names are two words or more |
| [CL0087](/errors/CL0087) | A row name that hides another name |
| [CL0088](/errors/CL0088) | An outer row's names inside an inner @for |
| [CL0089](/errors/CL0089) | A script name that hides a factory |
| [CL0090](/errors/CL0090) | Server environment variables in the browser |
| [CL0091](/errors/CL0091) | An event the element doesn't fire |
| [CL0092](/errors/CL0092) | An attribute the element doesn't take |
| [CL0093](/errors/CL0093) | A variable that changes without state() |
| [CL0094](/errors/CL0094) | Elements HTML doesn't nest |
| [CL0095](/errors/CL0095) | CSS imported in a component script |
| [CL0096](/errors/CL0096) | A value worked out once from state |
| [CL0097](/errors/CL0097) | A spread's attribute written again |
| [CL0098](/errors/CL0098) | Another library's store in the template |
| [CL0099](/errors/CL0099) | A browser-only global in the server render |
