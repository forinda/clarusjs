---
'clarusjs': patch
---

`vite build` and the dev server say a coded compile error's or warning's code (#2076): a line under the message, `see clarusjs explain CL0049, or https://clarusjs.com/errors/CL0049`, as `clarusjs check` prints it. A transform error also gives Vite its place, so the terminal and the dev overlay show the source line it points at. The message's first line is unchanged.
