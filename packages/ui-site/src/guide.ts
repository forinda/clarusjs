// What each component page says beyond its API (#1194, #1195): what it's for, when to pick something else, and the
// keys it answers to. Merged into the registry's entries (registry.ts), rendered by <whenToUse> and <keyTable>. Each
// keyboard model is taken from the part's code (@clarusjs/ui-primitives, src/registry/); arrows flip right to left.

/** A page's guidance: 3-5 use cases, alternatives (when, and the entry to pick), and its keys ([] for none of its own). */
export type Guide = { useCases?: string[]; instead?: [when: string, name: string][]; keys?: [key: string, does: string][] }

const MENU_KEYS: [string, string][] = [
  ['↓ / ↑', 'the next or previous item, wrapping'],
  ['Home / End', 'the first or last item'],
  ['a letter', 'the next item starting with it'],
  ['Enter / Space', 'chooses the item'],
  ['→ / ←', 'opens a submenu / closes it, back to its item'],
  ['Escape', 'closes the menu, focus back on what opened it'],
]
const DIALOG_KEYS: [string, string][] = [
  ['Tab / Shift+Tab', 'the next or previous control, staying inside while it is open'],
  ['Escape', 'closes it, focus back on what opened it'],
]
const CALENDAR_KEYS: [string, string][] = [
  ['← / →', 'the day before or after'],
  ['↑ / ↓', 'the same day a week before or after'],
  ['PageUp / PageDown', 'the month before or after (with Shift, the year)'],
  ['Home / End', 'the start or end of the week'],
  ['Enter / Space', 'picks the day'],
]
const SEGMENT_KEYS: [string, string][] = [
  ['↑ / ↓', 'the segment one up or down, wrapping at its ends'],
  ['PageUp / PageDown', 'ten up or down'],
  ['Home / End', "the segment's first or last value"],
  ['digits', "fill the segment; focus moves on once it's full"],
  ['Backspace / Delete', 'take back a digit / empty the segment'],
  ['← / → or Tab', 'the previous or next segment'],
]
const RANGE_KEYS: [string, string][] = [
  ['← / ↓, → / ↑', 'one step down or up'],
  ['PageUp / PageDown', 'a bigger step'],
  ['Home / End', 'the minimum or maximum'],
]
const DRAG_KEYS: [string, string][] = [
  ['Space / Enter', 'picks the focused item up, and drops it'],
  ['↑ / ↓', 'moves it a place up or down, each place announced'],
  ['Escape', 'cancels, the item back where it was'],
]

export const GUIDE: Record<string, Guide> = {
  // #1194: use cases and alternatives, starting with the most used components.
  button: {
    useCases: ['Submit or reset a form', 'Run an action on the page: save, delete, copy', 'Open a dialog, menu or popover', 'An icon action in a toolbar, named for screen readers'],
    instead: [['it goes to another page', 'navbar'], ['it switches something on or off and stays pressed', 'toggle'], ['it is one of a few choices in a row', 'button-group']],
    keys: [['Enter / Space', 'presses it']],
  },
  dialog: {
    useCases: ['Confirm a step with more to say than a sentence', 'A short form that shouldn\'t leave the page: rename, invite', 'Details of a row, over the list'],
    instead: [['it asks a yes-or-no question that needs an answer', 'alert-dialog'], ['it slides from an edge, or holds navigation on a phone', 'sheet'], ['it is a few choices next to a control', 'popover']],
    keys: DIALOG_KEYS,
  },
  menu: {
    useCases: ['A row\'s actions: edit, duplicate, delete', 'An account menu: profile, settings, sign out', 'Options that switch (a checkbox or radio item)'],
    instead: [['it picks a value for a form', 'select'], ['the actions should show without a click', 'toolbar'], ['it opens on right-click', 'context-menu']],
    keys: MENU_KEYS,
  },
  select: {
    useCases: ['Pick one of a known, short list in a form: a size, a country', 'A filter with a handful of values', 'Settings with fixed options'],
    instead: [['the list is long and people search it', 'combobox'], ['there are 2-5 options to see at once', 'radio-group'], ['it runs an action rather than setting a value', 'menu']],
    keys: [['Enter / Space / ↓', 'opens the list'], ['↑ / ↓', 'the previous or next option'], ['a letter', 'the next option starting with it'], ['Enter', 'picks it'], ['Escape', 'closes the list, nothing changed']],
  },
  tabs: {
    useCases: ['Views of one thing: a product\'s details, reviews and specs', 'Settings in sections, one shown at a time', 'Code in several languages'],
    instead: [['people need to compare the sections', 'accordion'], ['each section is its own page', 'nav-menu'], ['there are more sections than fit in a row', 'select']],
    keys: [['→ / ← (↓ / ↑ when vertical)', 'the next or previous tab, shown at once, wrapping'], ['Home / End', 'the first or last tab'], ['Tab', 'into the shown panel']],
  },
  tooltip: {
    useCases: ['Name an icon-only button', 'A keyboard shortcut beside an action', 'A short hint on a truncated label'],
    instead: [['it holds links or controls', 'popover'], ['it previews a link\'s target', 'preview-card'], ['people must read it to go on', 'alert']],
    keys: [['Tab (focus)', 'shows it'], ['Escape', 'hides it']],
  },
  combobox: {
    useCases: ['Pick from a long list by typing: a country, a person', 'Tag a record with several values', 'An input that suggests and only accepts listed values'],
    instead: [['the list is short and fixed', 'select'], ['any text is allowed and suggestions only help', 'autocomplete'], ['it runs commands', 'command']],
    keys: [['typing', 'filters the list'], ['↓ / ↑', 'opens it, then the next or previous option'], ['Home / End', 'the first or last option, while open'], ['Enter', 'picks the option'], ['Escape', 'closes the list'], ['Backspace', 'with several picked and nothing typed, removes the last']],
  },
  toast: {
    useCases: ['Confirm an action that worked: saved, sent', 'Say something failed in the background, with a retry', 'An undo after a delete'],
    instead: [['the message must be read before going on', 'alert-dialog'], ['it belongs to one part of the page', 'alert'], ['it is a field\'s error', 'field']],
    keys: [['Escape', 'dismisses the focused toast'], ['Tab', "to a toast's action and close button"]],
  },
  popover: {
    useCases: ['A few settings next to the control they change', 'A picker: a colour, an emoji, a date', 'A short form: share with, add a note'],
    instead: [['it only names something', 'tooltip'], ['it is a list of actions', 'menu'], ['it needs the whole page\'s attention', 'dialog']],
    keys: [['Enter / Space', 'on its trigger, opens and closes it'], ['Escape', 'closes it']],
  },
  checkbox: {
    useCases: ['Agree to terms before going on', 'Turn one option on or off in a form that is sent', 'Pick rows of a table'],
    instead: [['it takes effect at once, like a setting', 'switch'], ['only one of several can be picked', 'radio-group'], ['there are several related options', 'checkbox-group']],
    keys: [['Space', 'checks or unchecks it']],
  },

  // #1195: the keys of every other interactive component.
  accordion: { keys: [['↓ / ↑', 'the next or previous header'], ['Home / End', 'the first or last header'], ['Enter / Space', 'opens or closes its section']] },
  'alert-dialog': { keys: [['Tab / Shift+Tab', 'between its buttons, staying inside'], ['Escape', 'cancels it: a click outside never does']] },
  'appointment-picker': { keys: [['Enter / Space', 'opens the picker, then picks a day or a time'], ...CALENDAR_KEYS.slice(0, 4), ['Escape', 'closes the picker']] },
  autocomplete: { keys: [['↓ / ↑', 'the next or previous suggestion, wrapping'], ['Enter', 'takes the suggestion'], ['Escape', 'closes the suggestions, the text kept']] },
  calendar: { keys: CALENDAR_KEYS },
  carousel: { keys: [['← / →', 'on the focused track, scrolls a slide'], ['Tab', 'to the previous and next buttons and the dots'], ['Enter / Space', 'on a button or dot, goes to that slide']] },
  'chart-interactive': { keys: [['→ / ←', 'the next or previous point, its value announced'], ['Home / End', 'the first or last point'], ['Escape', 'clears the point']] },
  'checkbox-group': { keys: [['Tab', 'the next checkbox'], ['Space', 'checks or unchecks it']] },
  'chip-input': { keys: [['Enter / ,', 'adds the text as a chip'], ['Backspace', 'with nothing typed, removes the last chip']] },
  collapsible: { keys: [['Enter / Space', 'opens or closes it']] },
  command: { keys: [['⌘K / Ctrl+K', 'opens it, when given a shortcut'], ['↑ / ↓', 'the previous or next command, past disabled ones'], ['Home / End', 'the first or last command'], ['Enter', 'runs the command'], ['Escape', 'closes it']] },
  'context-menu': { keys: [['Shift+F10 / the menu key', 'opens it at the focused element'], ...MENU_KEYS] },
  'data-table': { keys: [['← / →', "on a focused column edge, narrows or widens the column"], ['Home / End', 'its narrowest or widest']] },
  'date-field': { keys: SEGMENT_KEYS },
  'date-picker': { keys: [['Enter / Space', 'opens the calendar, on the chosen day or today'], ...CALENDAR_KEYS, ['Escape', 'closes it, the date unchanged']] },
  'drag-drop': { keys: [...DRAG_KEYS.slice(0, 2), ['← / →', 'moves it to the zone before or after'], DRAG_KEYS[2]!] },
  'file-upload': { keys: [['Enter / Space', "on the zone's button, opens the file picker"], ['Tab', "to each file's remove button"]] },
  listbox: { keys: [['↑ / ↓', 'the previous or next option, past disabled ones'], ['Home / End', 'the first or last option'], ['Enter', 'picks the option (in a multiple list, picks or unpicks it)'], ['Space', 'the same, when the list has focus'], ['a letter', "the next option starting with what's typed, when the list has focus"]] },
  menubar: { keys: [['→ / ←', 'the next or previous menu'], ['↓', 'opens the menu'], ...MENU_KEYS] },
  'nav-menu': { keys: [['Tab', 'through the triggers and links'], ['Enter / Space', 'on a trigger, opens or closes its panel'], ['Escape', 'closes the panel']] },
  'number-field': { keys: [['↑ / ↓', "one step up or down (the browser's)"], ['PageUp / PageDown', 'ten steps'], ['Home / End', 'the minimum or maximum, when set']] },
  'otp-input': { keys: [['a digit', 'fills the box and moves to the next; on a filled box, replaces its digit'], ['Backspace', 'empties the box before and moves back'], ['← / →', 'the previous or next box'], ['Home / End', 'the first box, or the one after the last digit']] },
  'preview-card': { keys: [['Tab (focus)', 'on its trigger, shows the card'], ['Escape', 'hides it']] },
  'radio-group': { keys: [['↓ / → , ↑ / ←', 'the next or previous option, picked'], ['Tab', 'into the group (the picked option) and out of it']] },
  'range-slider': { keys: [['← / → (↓ / ↑)', 'one step down or up'], ['PageUp / PageDown', "a bigger step (the browser's)"], ['Home / End', 'the smallest or largest value it can take'], ['Tab', 'the next thumb']] },
  resizable: { keys: [['← / → (↑ / ↓ when stacked)', 'on the focused handle, one step smaller or larger'], ['Home / End', 'the smallest or largest']] },
  sheet: { keys: DIALOG_KEYS },
  sidebar: { keys: [['Enter / Space', 'on its trigger, opens it on a phone'], ['Escape', 'closes it on a phone']] },
  slider: { keys: RANGE_KEYS },
  'sortable-list': { keys: DRAG_KEYS },
  switch: { keys: [['Space', 'turns it on or off']] },
  'time-field': { keys: [...SEGMENT_KEYS, ['a / p', 'AM or PM, on that segment']] },
  toggle: { keys: [['Enter / Space', 'presses it, or lets it go'], ['→ / ←', 'in a group, the next or previous item, wrapping'], ['Home / End', 'in a group, the first or last item']] },
  toolbar: { keys: [['→ / ← (↓ / ↑ when vertical)', 'the next or previous control, wrapping'], ['Home / End', 'the first or last control']] },
  tree: { keys: [['↓ / ↑', 'the next or previous item in view'], ['Home / End', 'the first or last item'], ['→', 'opens a closed item, or goes to its first child'], ['←', 'closes an open item, or goes to its parent'], ['a letter', 'the next item starting with it'], ['Enter / Space', 'selects it (with onSelect), or opens or closes it']] },
  'virtual-grid': { keys: [['← / → / ↑ / ↓', 'the next cell'], ['PageUp / PageDown', 'a page up or down'], ['Home / End', "the row's first or last cell"], ['Ctrl+Home / Ctrl+End', 'the first or last cell']] },
  'virtual-list': { keys: [['↓ / ↑', 'the next or previous row'], ['PageUp / PageDown', 'a page up or down'], ['Home / End', 'the first or last row']] },
  navbar: { keys: [['Enter / Space', 'on the menu button, opens the menu on a phone'], ...DIALOG_KEYS] },
  // Interactive, with no keys of their own: native controls inside, or no keyboard model (their pages say what instead).
  avatar: { keys: [] },
  editor: { keys: [] },
  field: { keys: [] },
  form: { keys: [] },
  'grid-effect': { keys: [] },
  'signature-pad': { keys: [] },
  swipe: { keys: [] },
  'virtual-keyboard': { keys: [] },
}
