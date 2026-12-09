---
'clarusjs': minor
---

The plugin's `routes` and `layouts` options are typed by route pattern and rendering mode. A `routes` value is `'static' | 'server' | 'client'`, and a pattern in `routes`, `layouts[].include` or `layouts[].exclude` is a `RoutePattern`: once `clarusjs check` has written `.clarusjs/routes.d.ts`, editors offer the project's routes and their folders (`'/docs/*'`), and a pattern not starting with `/` or a mode typo is a type error. Any pattern starting with `/` is still accepted, so a route added since the last check isn't an error. A config that builds these from values typed as a plain `string` (a list kept in a variable without a type) needs them typed, for example `const layouts: ClarusOptions['layouts'] = [...]`; a config written in JavaScript is unaffected, and bad patterns and modes are still reported when the build starts.
