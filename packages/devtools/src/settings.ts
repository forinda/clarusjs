// The devtools' preferences, in localStorage: the page and the panel share it (the panel is served from the app's
// origin), so the window's S, M, L and the Settings tab set the same keys, and each hears the other's change.

/** The text size: the panel's root font size (its CSS is in rem), and the window's title bar. */
export const SCALE = 'clarusjs-devtools:scale'
export const SCALES = { s: ['Small', '14px'], m: ['Medium', '15px'], l: ['Large', '16px'] } as const
export type Scale = keyof typeof SCALES
export const readScale = (): Scale => { try { const v = localStorage.getItem(SCALE); return v === 'm' || v === 'l' ? v : 's' } catch { return 's' } }

/** Whether hovering a row of the Page tab's list outlines its component on the page: on unless turned off. */
export const HOVER = 'clarusjs-devtools:hover'
export const readHover = (): boolean => { try { return localStorage.getItem(HOVER) !== 'off' } catch { return true } }
