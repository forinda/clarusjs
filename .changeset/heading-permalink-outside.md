---
'@clarusjs/content': minor
'@clarusjs/theme-docs': patch
---

**Breaking:** a Markdown heading's permalink now follows the heading instead of sitting inside it: `<div class="heading-wrap"><h2 id="x">Text</h2><a class="header-anchor" href="#x" aria-label="Permalink to Text">#</a></div>`. Screen readers name the heading by its text alone (inside it, every heading read "Text Permalink to Text"). CSS that targets `h2 .header-anchor` should use `h2 + .header-anchor`. Lesson steps (`steps: true`) open before the wrapper. The docs theme lays the heading and its `#` out on one line, as before.
In the docs theme the `#` follows the heading's last word, also when the heading wraps, and is underlined.
Frontmatter `titleTemplate: false` writes `<title template="false">`, so the title stays as written when the site sets a title template.
