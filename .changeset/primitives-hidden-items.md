---
'@clarusjs/ui-primitives': patch
---

`rovingFocus()` and `typeahead()` skip hidden items (`hidden`, inside a `hidden` element, or `display: none`) as they skip disabled ones (#2039): the arrows no longer land on a filtered-out item, and a hidden first item no longer takes the group's Tab stop. An item hidden or disabled after the group started is noticed too.
