---
"clarusjs": patch
---

`vite build` says each of the plugin's warnings once ("a template isn't a page" came three times: Vite evaluates the config again for each environment) (#2238). Two views of one name (`src/emails/welcome.tscl` and `welcome.tpl` from an engine) fail the build before anything is built, and `clarusjs check` reports them, naming both files; the build got through the client and server builds and failed at prerender, leaving a server that crashed on import (#2229).
