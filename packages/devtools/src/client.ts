// The devtools client the dev server adds to each page (#1650): call() for the panel and the console, and the toggle,
// picker and tree (#1651, #1652). Plain DOM in a shadow root: nothing here goes through the app's loader or router.
import { call } from './rpc.ts'
import { mount } from './ui.ts'

;(globalThis as { __clarusjsDevtools?: { call: typeof call } }).__clarusjsDevtools = { call }
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => mount(), { once: true })
else mount()
