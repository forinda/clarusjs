---
'clarusjs': minor
---

A build links each page only the styles of the components it uses, as dev does (#824). Before, every page linked one stylesheet with every component's `<style>`, so a plain or `<style global>` rule in a component that one page uses (`h1 { color: red }`) reached every page in the build but not in dev. Now a page's components' styles (its layouts' included) come in one stylesheet, in the order dev links them, shared by every page that uses the same components. Components no page uses by tag or `@import` (views rendered with `render(name)`) keep their styles on every page. A site that relied on a component's global rules reaching pages that don't use it should move those rules to the layout or an imported stylesheet. The built stylesheets are now `.clarusjs/styles/cl-styles-<hash>.css`, one per set, instead of `.clarusjs/styles.css`.
