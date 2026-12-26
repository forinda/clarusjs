---
'@clarusjs/devtools': patch
---

A lighter look, and a window that stretches from any side. The floating window now resizes from all four edges and corners, not only its bottom-right corner: the opposite side stays put, it stops at the page's edges and at its minimum size, and the size is kept. Its title bar shows the text size as one outlined S/M/L control. In the panel, the selected component shows its kind, attach mode and status as separate chips, "Open in editor" is a quieter button, field labels are in sentence case, edges use one lighter line, and the Routes filter shows each count in a small pill.

A Settings tab at the foot of the rail holds the text size (in step with the window's S, M, L, and the way to set it in Vite DevTools' dock, which has no title bar) and a switch for hover highlighting. The Page tab shows the page's share of islands and static components, and the selected component has Highlight on the page and Copy props. The Requests tab filters by status class (2xx to 5xx), with a count each. The rail's buttons are round, with Settings set apart after a divider.
