---
'clarusjs': patch
---

Template engines for server views (#2120). The `engines` option (`engines: [{ extension: '.ejs', module: './src/engines/ejs.ts' }]`), which plugins can add to with `ctx.extend()`, makes each engine's files under `src/` views that `render()` from `clarusjs/views` renders through the engine's module, in the built server and in `vite dev`. The module's default export, an `EngineRender`, gets the template's text, the data, and `load(path, from?)` for includes, which read the build's templates without a filesystem. clarusjs ships and depends on no engine: the new Template engines guide has EJS and Handlebars recipes. `clarusjs check` types the templates' names in `.clarusjs/views.d.ts`. `vite build` and `clarusjs check` warn of an engine with no templates and of a template in a page folder. Two views with one name, a `.tscl` and a template, are now an error naming both files.
