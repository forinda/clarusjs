---
'clarusjs': patch
---

`navigate(url, { state })` in a browser without the Navigation API loads the page without its state, as before. Development now says so, once, instead of dropping it silently (#904). The navigation reference says to keep what the next page needs in the URL.
