// Context keys for the component API recipes (guide/component-api-recipes): one name and one type for both sides.
import { contextKey } from 'clarusjs/runtime'

/** The section's colour scheme. Public: islands may read it, so its value may be written into the page. */
export const themeKey = contextKey<'light' | 'dark'>('recipeTheme', { public: true })

/** The signed-in reader. Not public: only components without a script read it, and only what they render reaches the page. */
export const sessionKey = contextKey<{ name: string; token: string }>('recipeSession')

/** Which accordion item is open (its name). Not public: the items read it without a script, so nothing ships. */
export const accordionKey = contextKey<string>('recipeAccordion')

/** The menu a list's items are placed in (guide/context, #864). Public: the menu is an island, so its value is in the page. */
export const listMenuKey = contextKey<{ label: string }>('listMenu', { public: true })
