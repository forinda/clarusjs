---
'@clarusjs/ai': patch
---

The AGENTS.md section and the agent skill no longer say a component's root may be a `<fragment>`: several elements at the top, a root `<fragment>` or a lone root `<slot />`, or an `@for`, `@await` or text at the top, is a compile error (CL0049), as the guide says; `<fragment>` groups elements inside the root (#2100).
