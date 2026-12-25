---
'@clarusjs/ui': minor
'@clarusjs/ui-primitives': minor
---

Motion in `ui.css` runs on the compositor (#911, #910):

- The tabs and navigation-menu indicators are 1px bars scaled to the tab's or trigger's width, so they slide and grow with `transform` instead of animating `width`. The primitives set a unitless `--ui-tab-scale` and `--ui-nav-indicator-scale` next to the px `--ui-tab-w` and `--ui-nav-indicator-width`, which stay.
- The switch thumb travels by `translate` instead of animating `inset-inline-start`.

**Behaviour change:** under `prefers-reduced-motion: reduce`, parts keep their opacity and colour fades, shortened to `--ui-duration-fast`. Movement (transforms, translate, scale, sizes) still happens at once. Before, every transition was turned off.
