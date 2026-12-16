---
'clarusjs': patch
---

`clarusjs explain <path>` on an endpoint now describes it as one (#854): the file whose handler answers, that it answers every request, and its guards, instead of a server page's render, loader and "Islands decided per request". Its `--json` output names the endpoint file. A `.ts` file in `src/pages` that exports no handler (a helper) isn't called an endpoint, and a page the build has (a Markdown page, say) on an endpoint's route is the page, as the server serves it first.
