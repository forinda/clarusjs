---
title: "Code blocks"
group: "Writing"
order: 3
description: "Highlighted code in Markdown: languages, titles, line numbers and highlights, tabbed code groups, synced tabs, and code in templates."
---

# Code blocks

<p class="td-lead">Code blocks are highlighted at build time, with titles, line numbers, highlighted lines and tabbed groups, and ship no JavaScript.</p>

## Code

Fenced code is highlighted at build time with Shiki, in light and dark at once: the page's theme picks the colours with CSS, so no highlighter ships to the browser. `tscl` blocks are highlighted as templates.

Every one of [Shiki's languages](https://shiki.style/languages) is highlighted, by name or alias (` ```rust `, ` ```py `, ` ```tscl `): `@clarusjs/content` loads a language from its own Shiki the first time a page uses it, so there's nothing to install, and highlighting happens at build time only, so it costs the browser nothing. A language Shiki doesn't have is plain text.

`langs` adds a grammar of your own (a Shiki `LanguageRegistration`), or loads Shiki's by name up front, where a misspelt name fails the build:

```ts [vite.config.ts]
clarusjs({ sources: [markdown({ langs: ['rust', 'go'] })] })
```

```zig
const std = @import("std");

pub fn main() void {
    std.debug.print("Hello, {s}!\n", .{"clarusjs"});
}
```

```ts [vite.config.ts] {3}
import { defineConfig } from 'vite'
import clarusjs from 'clarusjs/vite'
export default defineConfig({ plugins: [clarusjs()] })
```

A name in brackets after the language (` ```ts [vite.config.ts] `) is the block's title, shown above it; `title="vite.config.ts"`, as Expressive Code writes it, works too {since=0.19.0}.

A `console` block is a terminal session: commands after `$ `, and what they print. Its Copy button {since=0.39.0} copies the commands only, without the prompts or the output, so a paste runs as it is. When the browser refuses the clipboard (a plain-HTTP preview, a denied permission), the button says Copy failed, and so does its status for screen readers.

```console
$ pnpm create clarusjs my-docs
Created my-docs
$ pnpm dev
  ➜  Local:   http://localhost:5173/
```

Mark lines with comments: `// [!code ++]`, `// [!code --]`, `// [!code focus]`, `// [!code highlight]`, `// [!code error]`. Add `:line-numbers` after the language for line numbers, and `{1,3-5}` to highlight lines. To number every block, pass `markdown({ lineNumbers: true })`: shell commands (`sh`, `bash`, `console`…) stay without, since they're copied rather than referred to by line, but a shell script is numbered: give it a file title (` ```bash [deploy.sh] `) or start it with `#!`. `:no-line-numbers` turns one block off.

```ts
import clarusjs from 'clarusjs/vite'
const site = clarusjs() // [!code --]
const site = clarusjs({ sources: [markdown({ lineNumbers: true, codeGroups: { tag: 'codeTabs', from: '@clarusjs/theme-docs/code-tabs.tscl' } })] }) // [!code ++]
```

`[!code error]` and `[!code warning]` mark a line red or amber, with a bar at its start:

```ts
const items = [{ price: 3, quantity: 2 }]
const count: number = '3' // [!code error]
const total = items.reduce((sum, item) => sum + item.price * item.quantity, 0) / items.length // NaN for an empty list [!code warning]
```

Give a block a class with `{.name}` after the language {since=0.14.0}, in braces of its own (next to `{1,3}`, not inside them): ` ```text {.error} ` renders `<div class="code-block language-text error">`, so a site can style a compiler's error output apart from a program's, with CSS only. Several work: `{.error .wide}`. A name is letters, digits, `_` and `-`.

```text {.error}
src/pages/index.tscl:3:9 clicks is not defined
```

```css
.code-block.error { border-inline-start: 3px solid var(--danger, #d1242f); }
```

Group blocks as tabs with `::: code-group`; the tabs work without JavaScript:

::: code-group
```sh [pnpm]
pnpm add @clarusjs/content
```
```sh [npm]
npm install @clarusjs/content
```
:::

### Synced tabs

For an SDK in several languages, name the groups: `::: code-group sdk`. Groups with the same name switch together, matching tabs by their label, and the choice is remembered for the next page and the next visit. A group without the reader's language keeps its tab. Set it up with theme-docs' component:

```ts [vite.config.ts]
markdown({ codeGroups: { tag: 'codeTabs', from: '@clarusjs/theme-docs/code-tabs.tscl' } })
```

Pick a language in one group below and the other follows. The second has Ruby, which the first doesn't: pick it, and the first keeps its tab.

::: code-group sdk
```ts [TypeScript]
import { Acme } from '@acme/sdk'

const client = new Acme({ key: process.env.ACME_KEY })
const user = await client.users.get('u_1')
```
```py [Python]
from acme import Acme

client = Acme(key=os.environ["ACME_KEY"])
user = client.users.get("u_1")
```
```go [Go]
import "github.com/acme/acme-go"

client := acme.New(os.Getenv("ACME_KEY"))
user, err := client.Users.Get("u_1")
```
```rust [Rust]
use acme::Acme;

let client = Acme::new(std::env::var("ACME_KEY")?);
let user = client.users().get("u_1").await?;
```
:::

::: code-group sdk
```ts [TypeScript]
function fibonacci(n: number): number {
  let [a, b] = [0, 1]
  for (let i = 0; i < n; i++) [a, b] = [b, a + b]
  return a
}
```
```py [Python]
def fibonacci(n: int) -> int:
    a, b = 0, 1
    for _ in range(n):
        a, b = b, a + b
    return a
```
```go [Go]
func fibonacci(n int) int {
	a, b := 0, 1
	for i := 0; i < n; i++ {
		a, b = b, a+b
	}
	return a
}
```
```rust [Rust]
fn fibonacci(n: u32) -> u64 {
    let (mut a, mut b) = (0, 1);
    for _ in 0..n {
        (a, b) = (b, a + b);
    }
    a
}
```
```ruby [Ruby]
def fibonacci(n)
  a, b = 0, 1
  n.times { a, b = b, a + b }
  a
end
```
:::

Without JavaScript, or without the option, each group works on its own. Your own component works too: it goes in each named group (`.code-group[data-sync]`), whose tabs are radio inputs, each followed by its label.

#### Many tabs, one row

A group of many files wraps its tabs onto more rows, which pushes the code down. `:scroll` keeps them on one row that scrolls sideways, while the code stays in place; `:wrap` keeps the wrapping (the default):

````md
::: code-group :scroll
```zig [build.zig]
…
```
```zig [src/main.zig]
…
```
:::
````

::: code-group :scroll
```zig [build.zig]
// build.zig
const std = @import("std");
```
```zig [src/main.zig]
// main.zig
const std = @import("std");
```
```zig [src/board.zig]
// board.zig
const std = @import("std");
```
```zig [src/race.zig]
// race.zig
const std = @import("std");
```
```zig [src/rider.zig]
// rider.zig
const std = @import("std");
```
```zig [src/course.zig]
// course.zig
const std = @import("std");
```
```zig [src/screen.zig]
// screen.zig
const std = @import("std");
```
```zig [src/server.zig]
// server.zig
const std = @import("std");
```
:::

With a name too, in either order: `::: code-group sdk :scroll`. The arrow keys move between tabs and bring the picked one into view. With a mouse, the wheel over the tabs scrolls them (the page scrolls on once the row ends), and a tab you pick comes to the middle of the row. An arrow at each end of the row, shown while tabs go on past it, scrolls it a page at a time, in browsers with CSS scroll buttons. To make every group on the site scroll, set it in the theme: `codeGroups: 'scroll'` (see [the docs theme](/docs-sites/docs-theme)); a group's own `:wrap` still wins.

#### Package-manager tabs across the site

Install commands for pnpm, npm and yarn, where a reader who picks npm once sees npm on every page. Give every such group the same name, on every page:

````md
::: code-group pm
```sh [pnpm]
pnpm add @acme/sdk
```
```sh [npm]
npm install @acme/sdk
```
```sh [yarn]
yarn add @acme/sdk
```
:::
````

::: code-group pm
```sh [pnpm]
pnpm add @acme/sdk
```
```sh [npm]
npm install @acme/sdk
```
```sh [yarn]
yarn add @acme/sdk
```
:::

::: code-group pm
```sh [pnpm]
pnpm add -D @acme/cli
```
```sh [npm]
npm install --save-dev @acme/cli
```
```sh [yarn]
yarn add --dev @acme/cli
```
:::

- **Why a name and not a component:** the choice is stored per group name (`pm`) for the whole site, so the groups need nothing but the name. Each stays a plain code block that a search engine, a reader without JavaScript and the copy button all read.
- **Labels are the key:** tabs match by their label's text, so write `[npm]` the same way everywhere; `[NPM]` is another tab.
- **Variants:** a group that adds `[bun]` works next to ones that don't: picking bun there leaves the others on their tab. For commands where only the manager's name changes, this site uses a component that writes all of them from one list ([`pm.tscl`](https://github.com/forinda/clarusjs/blob/main/packages/docs/src/components/pm.tscl)).

#### Commands per operating system

Setting an environment variable, which differs on Windows:

::: code-group os
```sh [macOS]
export ACME_KEY=sk_test_123
```
```sh [Linux]
export ACME_KEY=sk_test_123
```
```powershell [Windows]
$env:ACME_KEY = "sk_test_123"
```
:::

- **Why repeat the macOS and Linux tab:** a tab labelled `macOS and Linux` wouldn't match a reader's `macOS` from another group. Repeating the command keeps every group in step.
- **Variants:** when only Windows differs and repetition gets long, use two tabs, `[macOS and Linux]` and `[Windows]`, under a name of their own (`::: code-group shell`), so they keep in step with each other but not with `os`.

## Code in templates

Code in a `.tscl` page (a page that has to stay a template) can be highlighted the same way, at build time. Add `highlightTemplates()` from `@clarusjs/content` before clarusjs:

```ts
// vite.config.ts
import clarusjs from 'clarusjs/vite'
import markdown, { highlightTemplates } from '@clarusjs/content'

export default defineConfig({ plugins: [highlightTemplates(), clarusjs({ sources: [markdown()] })] })
```

Then give a code block its language with `lang`:

```tscl
<pre><code verbatim lang="ts">const answer = 42</code></pre>
```

- `<code verbatim lang="…">` shows the code exactly as written, `{{ }}` and `@` included.
- `<pre verbatim lang="…">` does the same for a sample that contains `</code>` itself.
- A `<code lang="…">` without `verbatim` is template text: write `&lt;` for `<`.

Only static blocks are highlighted. A block with `{{ }}` holes, which changes with the page's data, is left as written, and the build says so. clarusjs itself never loads Shiki: the plugin is part of `@clarusjs/content`.
