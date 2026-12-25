---
'clarusjs': minor
---

A new lint rule, `variant-selector` (#825 P7): a component's root that binds `[data-x]` to a prop typed as a union of strings, styled by `[data-x='v']` rules in its `<style scoped>`, gets a warning for a rule whose value isn't in the union (a typo that styles nothing) and for a member, other than the default, with no rule. `clarusjs check`, `vite build` and the editor report it at the selector or the binding.
