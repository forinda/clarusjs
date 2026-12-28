# clarusjs for VS Code

Support for [clarusjs](https://clarusjs.com) `.tscl` templates.

- **The clarusjs language server**, bundled: template errors as you type, HTML/CSS/Emmet, components (completion, hover, go to definition), references and renames (moving a `.tscl` file updates its `@import`s), semantic colouring.
- **Syntax highlighting:** HTML, with TypeScript in `{{ }}` holes, bindings, blocks and `<script>`; CSS in `<style>`; `{{-- comments --}}`.
- **Snippets:** new pages, components, template pieces and `.load.ts` files.
- **Editing:** comment toggling (`{{-- --}}`), bracket matching and auto-closing, Emmet. A file icon for `.tscl`.
- **Tailwind CSS:** class suggestions in `.tscl` with the Tailwind CSS IntelliSense extension installed.

Type errors, hover and completion inside expressions come from TypeScript 7.1 with clarusjs's content mapper (one `contentMappers` line in `tsconfig.json`).

**Versions:** the extension has its own version number, not clarusjs's. In a trusted workspace whose project has clarusjs installed, the language server uses that clarusjs, so templates are read as your version reads them. Otherwise it uses the compiler it bundles, from the clarusjs of its release, which reads that release's syntax and every earlier one's: the template syntax only grows. Type checking inside templates always uses the clarusjs in your project.

Setup and details: [Editor setup](https://clarusjs.com/guide/editor).
