---
'clarusjs': patch
---

Fixes from the review of the 0.36 changes, before release:

- Forms with `typed: true`: a radio group whose picked option has a value keeps it when another option's value is empty (emptiness is the bound value's, per path). `submit` gets the values typed as sent, `Typed<T>` (exported from `clarusjs/forms`): an empty text field is `undefined`, `number | ''` is `number | undefined`, nested fields and rows too.
- Events: `.passive` and ordinary handlers of one type in one island run in path order, so an inner `(wheel.passive.stop)` stops an outer `(wheel)`. An event that doesn't bubble, stopped before its target, leaves no listeners piling up there, and a `.passive` one stays passive at its target.
- The loader's reload on a removed chunk: not for an island a navigation took away, with its held events released first (a reload a `beforeunload` cancels leaves the native fallback working), and once per URL however many others reloaded.
- Client routes: `beforeSwap` hooks run once per navigation; a navigation overtaken while its stylesheets load changes nothing (title, `<html>` attributes, head tags); a page's new stylesheets go in its order around the ones kept. A link to a client route with a dot in a parameter (`/users/john.smith`) is taken over again; file links load natively with fragment navigation only.
- Fragment navigation: islands in a kept element take their new props by component, so a sibling come or gone doesn't shift them.
- Motion: a moved row with `transform: none` slides instead of jumping.
- `clarusjs check`: an element spread takes attributes without a DOM property (`itemprop`, `itemscope`, `itemtype`) and a readonly list of styles from props.
