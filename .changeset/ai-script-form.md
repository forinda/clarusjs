---
"@clarusjs/ai": patch
---

The guidance `clarusjs-ai agents` and `clarusjs-ai skill` install now teaches the script form: `defProps<T>()`, `defModel<T>()` and `defEvents<T>()` in `<script lang="ts">`, with `@input`/`@model` mentioned as the alternative. It no longer says that any component with a `<script>` is an island; a script that only declares ships nothing. It adds short sections on folder layouts (`+layout.tscl`), guards (`+guard.ts`), endpoints, forms (`form()` with `[engine]`), `@await` and `<style scoped>`. Every example in it compiles and passes lint (tested).
