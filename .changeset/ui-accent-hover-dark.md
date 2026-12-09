---
'@clarusjs/ui': patch
---

`--ui-accent-hover` lightens in dark mode instead of darkening (`light-dark()`: 10% black in light, 20% white in dark), so a primary button's text gains contrast on hover (6.91:1 at rest, 8.62:1 hovered; it was 5.30:1).
