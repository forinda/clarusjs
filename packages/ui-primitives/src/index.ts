// @clarusjs/ui-primitives: behaviours for accessible components, each a function of an element that returns how to
// stop it, for [use]="…" in a clarusjs island. Import what you use: each is its own module, so an island ships only that.
export { rovingFocus, type RovingFocusOptions } from './roving-focus.ts'
export { typeahead, type TypeaheadOptions } from './typeahead.ts'
export { dismiss, type DismissOptions } from './dismiss.ts'
export { enter, exit } from './transition.ts'
export { focusReturn } from './focus-return.ts'
export { position, type PositionOptions } from './position.ts'
export { type ToastOptions, toast, updateToast, dismissToast, toasts, subscribeToasts, clearToasts, createToaster } from './toast.ts'
export { SIDEBAR_KEY, SIDEBAR_SCRIPT, toggleSidebar } from './sidebar.ts'
// ponytail: resizeColumn isn't here, since all of these together are held to 3.5 KB + 384 gzip (test/package.test.ts) and it would take them past;
// import it as '@clarusjs/ui-primitives/resize-column.js'. Add it here with the budget raise, if that comes.
