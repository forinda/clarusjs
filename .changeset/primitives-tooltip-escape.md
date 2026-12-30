---
'@clarusjs/ui-primitives': patch
---

`tooltipTrigger()`: Escape closes its tooltip wherever focus is, so a tooltip shown by hover can be dismissed (WCAG 1.4.13), and stopping it (the trigger removed by an `@if`) hides a tooltip it left open (#2040).
