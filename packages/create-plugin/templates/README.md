# __NAME__

A [clarusjs](https://clarusjs.com) plugin.

```ts
// vite.config.ts
import { defineConfig } from 'vite'
import clarusjs from 'clarusjs/vite'
import __ID__ from '__NAME__'

export default defineConfig({ plugins: [clarusjs(), __ID__()] })
```

## Developing it

```sh
npm install
npm test        # checkPlugin(): the plugin rules, and two builds of test/fixture
npm run build   # dist/
```

`checkPlugin()` takes the plugin itself, not its factory: when your plugin needs options, pass them in the test (`checkPlugin(__ID__({ ... }))`). The rules it checks: https://clarusjs.com/reference/plugins#testing-a-plugin
