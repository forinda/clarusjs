---
"clarusjs": patch
---

A component in an island's slot content that's rendered again after the island updates now drops attributes it no longer has. Before, a `[disabled]` set once stayed: in a checkbox group, an item disabled while another was ticked stayed disabled after that one was unticked.
