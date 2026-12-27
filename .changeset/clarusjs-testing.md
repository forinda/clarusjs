---
'clarusjs': minor
---

`clarusjs/testing` (experimental): `render(component, { props, slots, options, attach })` puts a component's server HTML in the document and attaches its islands with the page's own loader, nested islands and `[(x)]` between them included. The result has `emitted()` and `models()` (what the islands sent their parent), `rerender(props)` and `unmount()`; `cleanup()` unmounts everything after a test, and `strip(html)` takes out markers, `<cl-island>` wrappers, `data-cl-*` attributes and scope classes for snapshots. Tests only, no dependency (#893).
