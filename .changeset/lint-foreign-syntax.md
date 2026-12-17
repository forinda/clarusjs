---
'clarusjs': patch
---

The `attribute-name` lint rule says what to write instead of another framework's syntax (#874): Vue's `@click`, `v-on:x`, `:x`, `v-bind:x`, `v-if`, `v-for`, `v-show` and `v-model`; Angular's `*ngIf`, `*ngFor` and `[(ngModel)]`; Svelte's `bind:x`. It used to suggest `data-@click`.
