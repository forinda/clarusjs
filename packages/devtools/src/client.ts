// The devtools client the dev server adds to each page (#1650): the toggle, the panel and the picker (#1651, #1653),
// and window.__clarusjsDevtools for the panel and the console. Nothing here goes through the app's loader or router.
import { hub } from 'virtual:clarusjs-devtools/config'
import { mount } from './ui.ts'

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => mount({ hub }), { once: true })
else mount({ hub })
