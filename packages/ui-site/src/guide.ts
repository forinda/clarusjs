// What each component page says beyond its API (#1194, #1195): what it's for, when to pick something else, and the
// keys it answers to. Merged into the registry's entries (registry.ts), rendered by <when-to-use> and <key-table>. Each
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

/** #1194, the rest: use cases and alternatives by group, merged after GUIDE (registry.ts). */
export const USES: Record<string, Pick<Guide, 'useCases' | 'instead'>> = {
  // Form
  input: {
    useCases: ['A name, an email address or a search term', 'A URL, a phone number or a password, with the matching type', 'A value with an icon or a unit beside it'],
    instead: [['the answer runs to several lines', 'textarea'], ['it is a number with steps and limits', 'number-field'], ['it picks from a known list as the person types', 'autocomplete']],
  },
  textarea: {
    useCases: ['A message, a comment or a description', 'Notes or an address over several lines', 'Pasted text: a list, a key, a log'],
    instead: [['the answer fits one line', 'input'], ['it needs bold, links or mentions', 'editor']],
  },
  'file-upload': {
    useCases: ['Attach documents to a form', 'Upload a profile picture or a few photos, with previews', 'Drop files in, checked by type, size and count before sending'],
    instead: [['it is a signature drawn on screen', 'signature-pad'], ['the files go into a message as it is written', 'editor']],
  },
  'signature-pad': {
    useCases: ['Sign a delivery, a consent form or a contract', 'Accept terms with a signature that the form sends as a picture', 'Sign on a tablet at a counter'],
    instead: [['a ticked box is enough to agree', 'checkbox'], ['it is a file the person already has', 'file-upload']],
  },
  'otp-input': {
    useCases: ['A sign-in code sent by text or email', 'A two-factor code from an authenticator app', 'A short pairing or invite code'],
    instead: [['the code is long or has letters and dashes', 'input']],
  },
  calendar: {
    useCases: ['Pick a day or a range shown on the page, not in a popup', 'A booking page where the month is the main thing', 'Show which days are available and which are not'],
    instead: [['the date opens from a field in a form', 'date-picker'], ['the date is typed, such as a birth date', 'date-field'], ['it is a date and a time together', 'appointment-picker']],
  },
  'date-picker': {
    useCases: ['A date in a form: a due date, a start date', 'A range: check-in and check-out', 'A date within limits, such as no day in the past'],
    instead: [['the date is known and typed faster, such as a birth date', 'date-field'], ['a time goes with it', 'appointment-picker'], ['the month should stay on the page', 'calendar']],
  },
  'appointment-picker': {
    useCases: ['Book a meeting or a call', 'Schedule a post or a reminder', 'Pick a delivery slot'],
    instead: [['only a date is needed', 'date-picker'], ['only a time is needed', 'time-field']],
  },
  label: {
    useCases: ['Name a field so a click on the name focuses it', 'Name a checkbox, a radio or a switch', 'Give a screen reader the field\'s name'],
    instead: [['a description and an error go with it', 'field'], ['it names a group of fields', 'fieldset']],
  },
  switch: {
    useCases: ['A setting that applies at once: notifications, dark mode', 'Turn a feature on or off in a list of settings', 'Show a setting\'s state at a glance'],
    instead: [['it is confirmed with a Save button', 'checkbox'], ['it is a button in a toolbar that stays pressed', 'toggle']],
  },
  'radio-group': {
    useCases: ['One choice from two to five, all shown: a plan, a shipping speed', 'An answer the person should compare before picking', 'A setting with a few named options'],
    instead: [['there are many options', 'select'], ['several can be chosen', 'checkbox-group'], ['the options are buttons in a row', 'toggle']],
  },
  form: {
    useCases: ['Sign-up, sign-in and settings forms', 'A form whose errors show on their fields and in a summary', 'A submit that waits for the server and shows its errors'],
    instead: [['it is one field and a button, such as a search', 'input-group'], ['it is a few steps long', 'stepper']],
  },
  field: {
    useCases: ['A field with a label, a hint and an error, wired for screen readers', 'Any field in a form that checks what was typed', 'A required field, marked so'],
    instead: [['it only needs a name', 'label'], ['several fields share one name', 'fieldset']],
  },
  listbox: {
    useCases: ['Pick several from a list that stays in view', 'A list in groups with a search field over it', 'A list beside the content, such as a filter panel'],
    instead: [['the list should open from a button', 'select'], ['the person types to find the value', 'combobox'], ['there are only a few options', 'checkbox-group']],
  },
  autocomplete: {
    useCases: ['A search box with suggestions', 'A city or a company typed, with matches offered', 'Any text where a suggestion helps but anything typed is allowed'],
    instead: [['the value must be one of the options', 'combobox'], ['each value typed becomes a chip', 'chip-input']],
  },
  'chip-input': {
    useCases: ['Tags on a post', 'Email addresses to invite', 'Keywords for a search filter'],
    instead: [['the values come only from a list', 'listbox'], ['there is one value', 'input']],
  },
  'checkbox-group': {
    useCases: ['Several choices from a short list: interests, days of the week', 'Permissions or features to turn on', 'Filters with a box that checks them all'],
    instead: [['only one can be chosen', 'radio-group'], ['the list is long or needs a search', 'listbox']],
  },
  fieldset: {
    useCases: ['An address: street, city and postcode together', 'A section of a long form with its own heading', 'Fields that are turned off together'],
    instead: [['it is one field with its label and error', 'field'], ['the sections are steps', 'stepper']],
  },
  'date-field': {
    useCases: ['A birth date or an expiry date, typed', 'A date the person knows without a calendar', 'A date in the locale\'s order, read out segment by segment'],
    instead: [['seeing the month helps to choose', 'date-picker'], ['a time goes with it', 'appointment-picker']],
  },
  'time-field': {
    useCases: ['An opening or closing time', 'A time of day for a reminder', 'A time in the locale\'s 12- or 24-hour format'],
    instead: [['it comes with a date and set slots', 'appointment-picker']],
  },
  'number-field': {
    useCases: ['A quantity in a cart', 'A number of guests or seats', 'A price or a percentage, shown formatted'],
    instead: [['the exact number matters less than where it sits in a range', 'slider'], ['it is a range with two ends', 'range-slider']],
  },
  'range-slider': {
    useCases: ['A price range in a shop\'s filters', 'An age or a date range', 'A minimum and a maximum together'],
    instead: [['it is one value', 'slider'], ['the exact numbers should be typed', 'number-field']],
  },
  editor: {
    useCases: ['A chat composer with mentions, emoji and Send', 'A comment box with bold, links and lists', 'Notes or a document with headings and blocks'],
    instead: [['plain text is enough', 'textarea']],
  },
  slider: {
    useCases: ['Volume or brightness', 'A setting where a rough value is fine', 'A value seen change as it moves, such as a preview'],
    instead: [['the exact number matters', 'number-field'], ['it is a range with two ends', 'range-slider']],
  },
  'input-group': {
    useCases: ['A search field with its button', 'A price with its currency', 'A URL with its https:// prefix'],
    instead: [['it needs a label, a hint and an error', 'field']],
  },
  toggle: {
    useCases: ['Bold, italic and underline in a toolbar', 'A view switch: list or grid', 'Mute or pin, pressed until pressed again'],
    instead: [['it is a setting that applies at once', 'switch'], ['it runs an action and doesn\'t stay pressed', 'button']],
  },
  // Misc
  direction: {
    useCases: ['A site in Arabic, Hebrew or Persian', 'A page with one right-to-left section, such as a quote', 'Check that a layout mirrors before shipping a translation'],
    instead: [['it is about where a popover opens, not the text\'s direction', 'popover']],
  },
  'virtual-keyboard': {
    useCases: ['A chat field that stays above the keyboard on a phone', 'A sheet or a dialog with a form, on a phone', 'Toasts that should not hide behind the keyboard'],
    instead: [['the form would sit better in a panel from the bottom edge', 'sheet']],
  },
  swipe: {
    useCases: ['Swipe a row to reveal Archive or Delete', 'Swipe a toast away', 'Drag a sheet down to close it'],
    instead: [['the action needs to be found without a gesture', 'menu'], ['it moves items into a new order', 'sortable-list']],
  },
  'sortable-list': {
    useCases: ['Reorder a playlist or a to-do list', 'Rank priorities', 'Set the order of a menu\'s links'],
    instead: [['items also move between lists', 'drag-drop'], ['the list is too long to render whole', 'virtual-list']],
  },
  'drag-drop': {
    useCases: ['A kanban board: cards across columns', 'Assign people to teams', 'Sort files into folders'],
    instead: [['it reorders one list', 'sortable-list'], ['the files come from the computer', 'file-upload']],
  },
  typography: {
    useCases: ['A blog post or an article from Markdown', 'Help pages or docs from a CMS', 'Terms and privacy pages'],
    instead: [['it is a card or a panel of the app', 'card']],
  },
  stepper: {
    useCases: ['A checkout: cart, shipping, payment', 'An onboarding of a few steps', 'A long form split into parts, with where the person is'],
    instead: [['the steps can be visited in any order', 'tabs'], ['it shows how much of a task is done', 'progress']],
  },
  badge: {
    useCases: ['A status: Draft, Paid, Overdue', 'A count next to a tab or a link', 'A tag on a card: New, Beta'],
    instead: [['it can be removed or edited', 'chip-input'], ['it is a message to read', 'alert']],
  },
  skeleton: {
    useCases: ['A card or a list while its data loads', 'A profile while its picture and name load', 'Keep the layout still until the content comes'],
    instead: [['the wait has no shape to show', 'spinner'], ['the wait has a known length', 'progress']],
  },
  kbd: {
    useCases: ['Show a shortcut in a menu or a tooltip: Ctrl K', 'Keys in help text and docs', 'A key in a list of shortcuts'],
    instead: [['it is code, not a key', 'typography']],
  },
  progress: {
    useCases: ['An upload or a download', 'An import or an export with a known size', 'Steps done out of a total'],
    instead: [['it is a value in a range, not a task', 'meter'], ['nothing is known about how long it takes', 'spinner']],
  },
  meter: {
    useCases: ['Storage used out of a quota', 'A password\'s strength', 'A score or a rating out of a maximum'],
    instead: [['it is a task moving to done', 'progress'], ['several values over time', 'chart']],
  },
  spinner: {
    useCases: ['A button waiting for the server', 'A short load with no shape to show', 'A refresh in a panel'],
    instead: [['the content\'s shape is known', 'skeleton'], ['the time left is known', 'progress']],
  },
  empty: {
    useCases: ['A list with nothing in it yet, and a button to add the first', 'A search with no results', 'A dashboard before any data'],
    instead: [['it is an error to fix', 'alert']],
  },
  'grid-backdrop': {
    useCases: ['A hero section on a landing page', 'A pricing or a features section', 'A quiet backdrop behind a demo'],
    instead: [['the grid should react to the pointer', 'grid-effect']],
  },
  'grid-effect': {
    useCases: ['A landing page\'s hero that answers the pointer', 'A section that invites a closer look', 'A playful backdrop on touch screens'],
    instead: [['the grid should stay still', 'grid-backdrop']],
  },
  // Panel
  resizable: {
    useCases: ['A list beside its details, the split dragged', 'An editor beside its preview', 'A sidebar the person can widen'],
    instead: [['the panel opens and closes rather than resizes', 'sidebar'], ['one panel at a time is enough', 'tabs']],
  },
  'scroll-area': {
    useCases: ['A long list in a fixed-height panel', 'A sidebar\'s links on a short screen', 'A code block or a log that scrolls'],
    instead: [['the list has thousands of rows', 'virtual-list']],
  },
  card: {
    useCases: ['A product, a post or a person in a grid', 'A settings section with its own title and actions', 'A dashboard tile'],
    instead: [['the items have their own heights in columns', 'masonry'], ['it is a message to read', 'alert']],
  },
  separator: {
    useCases: ['Between groups of links or menu items', 'Between sections of a card', 'Between toolbar groups'],
    instead: [['the sections need their own boxes', 'card']],
  },
  accordion: {
    useCases: ['Questions and answers on a help page', 'Sections of a long form or a settings page', 'Filters in groups'],
    instead: [['it is one section that opens', 'collapsible'], ['the sections are better side by side', 'tabs']],
  },
  collapsible: {
    useCases: ['Show more of a long description', 'Advanced options under a form', 'A section of a sidebar that folds'],
    instead: [['several sections open one at a time', 'accordion'], ['it should float over the page', 'popover']],
  },
  'aspect-ratio': {
    useCases: ['A video embed at 16:9', 'Product photos of one shape in a grid', 'A map or a chart that keeps its shape'],
    instead: [['the pictures keep their own heights', 'masonry']],
  },
  // Menu
  toolbar: {
    useCases: ['An editor\'s formatting buttons', 'Actions over a table or a list', 'Media controls'],
    instead: [['the actions fit behind one button', 'menu'], ['it is a row of menus', 'menubar']],
  },
  menubar: {
    useCases: ['An app with File, Edit and View menus', 'A desktop-like tool in the browser', 'Many commands in a few named groups'],
    instead: [['it is site navigation', 'nav-menu'], ['there are only a few actions', 'toolbar']],
  },
  'nav-menu': {
    useCases: ['A site header with dropdown panels: Products, Resources', 'A marketing site with many pages in groups', 'Links with short descriptions in a panel'],
    instead: [['the navigation sits beside the page', 'sidebar'], ['it is a plain header with a few links', 'navbar']],
  },
  'context-menu': {
    useCases: ['Right-click a file for Rename and Delete', 'Actions on a canvas or a map at a point', 'A long press on a row on touch screens'],
    instead: [['the actions should show without a right-click', 'menu']],
  },
  breadcrumb: {
    useCases: ['A page deep in a docs or a shop\'s tree', 'A file\'s path in a storage app', 'A way back up from a detail page'],
    instead: [['it shows steps of a task, not places', 'stepper']],
  },
  sidebar: {
    useCases: ['An app\'s main navigation', 'A docs site\'s sections', 'A dashboard with many pages'],
    instead: [['the navigation sits at the top', 'navbar'], ['it is a nested tree of items', 'tree']],
  },
  navbar: {
    useCases: ['A site\'s header: logo, links and a sign-in button', 'A marketing site on phones and desktops', 'An app\'s top bar with an account menu'],
    instead: [['the links open panels of their own', 'nav-menu'], ['the navigation has many sections', 'sidebar']],
  },
  // Data
  table: {
    useCases: ['A short list of records with columns', 'Prices or specs to compare', 'An invoice\'s lines'],
    instead: [['it sorts, filters and pages', 'data-table'], ['it has thousands of rows', 'virtual-list']],
  },
  'virtual-list': {
    useCases: ['A chat history or a log of thousands of lines', 'A long contact or product list', 'Search results that keep coming'],
    instead: [['it has columns and cells to move through', 'virtual-grid'], ['the list is short', 'table']],
  },
  'virtual-grid': {
    useCases: ['A spreadsheet in the browser', 'A large data set with many columns', 'A grid moved through with the arrow keys'],
    instead: [['it is one column of rows', 'virtual-list'], ['it sorts and pages a few hundred rows', 'data-table']],
  },
  tree: {
    useCases: ['A file tree', 'Nested categories or folders', 'Navigation with sections inside sections'],
    instead: [['it is one level of navigation', 'sidebar'], ['the levels open as panels', 'accordion']],
  },
  'data-table': {
    useCases: ['An admin list of users or orders', 'Rows to sort, search and filter', 'A report the URL can share, filters and all'],
    instead: [['it is a short, fixed table', 'table'], ['it has many thousands of rows', 'virtual-grid']],
  },
  pagination: {
    useCases: ['Search results across pages', 'A blog\'s list of posts', 'A table\'s pages'],
    instead: [['the list should keep growing as it scrolls', 'virtual-list']],
  },
  // Overlay
  'preview-card': {
    useCases: ['A person\'s card over their name in a feed', 'A page\'s summary over a link to it', 'A product\'s picture and price over its name'],
    instead: [['it is a short label for a control', 'tooltip'], ['it holds controls to use', 'popover']],
  },
  sheet: {
    useCases: ['Navigation on a phone', 'Filters beside a list of results', 'A form or details that slide in without leaving the page'],
    instead: [['it belongs in the middle of the screen', 'dialog'], ['it stays beside the page on larger screens', 'sidebar']],
  },
  'alert-dialog': {
    useCases: ['Delete a project, an account or a file', 'Leave a page with unsaved changes', 'Cancel a subscription'],
    instead: [['the step can be undone, so a toast with Undo is enough', 'toast'], ['it has more to show than a question', 'dialog']],
  },
  command: {
    useCases: ['A ⌘K palette to jump to any page or setting', 'Run an action by typing its name', 'Search across an app\'s records from anywhere'],
    instead: [['it picks a value for one field', 'combobox'], ['there are only a few actions', 'menu']],
  },
  // Media
  carousel: {
    useCases: ['Product photos on a product page', 'Testimonials one at a time', 'A row of cards that swipes on phones'],
    instead: [['all the pictures should show at once', 'masonry'], ['the slides are pages of a list', 'pagination']],
  },
  avatar: {
    useCases: ['A person in a comment or a message', 'The signed-in account in a header', 'A team\'s members in a row'],
    instead: [['it is a status or a count', 'badge']],
  },
  masonry: {
    useCases: ['A photo gallery', 'A board of notes or pins', 'Cards of many heights, such as testimonials'],
    instead: [['every item has one shape', 'aspect-ratio'], ['the items need a reading order across rows', 'card']],
  },
  // Chart
  chart: {
    useCases: ['Visits or sales over time on a dashboard', 'A comparison of a few categories', 'A small chart in a report, drawn on the server'],
    instead: [['the reader should pick a range and read each point', 'chart-interactive'], ['it is one value against a maximum', 'meter']],
  },
  'chart-interactive': {
    useCases: ['A dashboard chart with 7, 30 and 90 day views', 'Read each point\'s value under the pointer or with the arrow keys', 'Compare two series over time'],
    instead: [['the chart only needs to be seen', 'chart'], ['the exact numbers matter most', 'table']],
  },
  // Button
  'button-group': {
    useCases: ['Previous and Next together', 'Save with a menu of other ways to save', 'Zoom in and out'],
    instead: [['one of them stays pressed', 'toggle'], ['it is a longer row of tools', 'toolbar']],
  },
  // Messages
  alert: {
    useCases: ['An error at the top of a form', 'A notice on a page: maintenance, a trial ending', 'A warning before a risky setting'],
    instead: [['it comes and goes after an action', 'toast'], ['it needs an answer before anything else', 'alert-dialog']],
  },
}
