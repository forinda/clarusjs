// Event modifiers (#444): (type.mods)="…"; each modifier is a guard line run before the handler.

const KEYS: Record<string, string> = {
  enter: 'Enter', esc: 'Escape', escape: 'Escape', space: ' ', tab: 'Tab',
  up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight',
  delete: 'Delete', backspace: 'Backspace', home: 'Home', end: 'End', pageup: 'PageUp', pagedown: 'PageDown',
}
const SYSTEM = ['ctrl', 'shift', 'alt', 'meta']
const KEY_EVENTS = new Set(['keydown', 'keyup', 'keypress'])
// #832·11: events with a button (MouseEvent.button) and system keys: .left/.middle/.right, .ctrl…, .exact
const MOUSE_EVENTS = new Set(['click', 'dblclick', 'auxclick', 'contextmenu', 'mousedown', 'mouseup', 'pointerdown', 'pointerup'])
const BUTTONS: Record<string, number> = { left: 0, middle: 1, right: 2 }
const bare = (type: string) => type.replace(/^(window|document):/i, '')
const mouse = (type: string) => MOUSE_EVENTS.has(bare(type))
const ORDER = ['prevent', 'stop', 'self', 'once', 'passive']

/** (name.mods): the event type, and its modifiers in the order written. */
export function splitEvent(name: string): { type: string; mods: string[] } {
  const [type, ...mods] = name.split('.')
  return { type: type!, mods }
}

/** Why a modifier list is wrong for this event, or null. */
export function modifierError(type: string, mods: string[]): string | null {
  const keys = mods.map((m) => m.toLowerCase())
  // #832·10: a passive listener's preventDefault() does nothing
  if (keys.includes('passive') && keys.includes('prevent')) return ".passive can't .prevent: a passive listener's preventDefault() does nothing; drop one"
  for (const m of mods) {
    const key = m.toLowerCase()
    if (ORDER.includes(key)) continue
    if (mouse(type) && key in BUTTONS) {
      if (key != 'left' && /^(dbl)?click$/.test(bare(type))) return `(${type}) fires for the main button only: use (contextmenu) for .right, (auxclick.middle) for .middle`
      continue
    }
    if (key == 'exact' || SYSTEM.includes(key)) {
      if (!KEY_EVENTS.has(bare(type)) && !mouse(type)) return `.${m} ${key == 'exact' ? 'is' : 'is a key:'} for key and mouse events: (keydown), (keyup), (click), (mousedown)…`
      continue
    }
    if (KEYS[key] || /^[a-z0-9]$/.test(key)) {
      // (document:keydown.esc): targetWarning says what's wrong with it
      if (!KEY_EVENTS.has(bare(type))) return `.${m} is a key: for ${[...KEY_EVENTS].map((e) => `(${e})`).join(', ').replace(/, ([^,]*)$/, ' and $1')}`
      continue
    }
    return `unknown modifier .${m}: use ${ORDER.join(', ')}, a key (enter, esc, space, tab, up, down, left, right, a letter…), ctrl, shift, alt, meta, exact, or a mouse button (left, middle, right)`
  }
  return null
}

/** The guard: keys, buttons and .self first (a miss does nothing), then .once (`__cl_done`), .prevent, .stop. */
export function guardCode(mods: string[], type = ''): string {
  const keys = mods.map((m) => m.toLowerCase())
  const tests: string[] = []
  const buttons = mouse(type) ? keys.filter((k) => k in BUTTONS) : []
  const named = keys.filter((k) => !buttons.includes(k) && (KEYS[k] || /^[a-z0-9]$/.test(k)))
  if (named.length) tests.push(`(${named.map((k) => (KEYS[k] ? `$event.key === ${JSON.stringify(KEYS[k])}` : `$event.key?.toLowerCase() === ${JSON.stringify(k)}`)).join(' || ')})`)
  // #832·11: a keystroke an IME is composing (CJK input) isn't the key: Safari sends the Enter that confirms it with
  // isComposing false but keyCode 229. Only with key modifiers: Android keyboards send 229 for every key.
  if (named.length || !mouse(type) && keys.some((k) => SYSTEM.includes(k))) tests.unshift('!$event.isComposing && $event.keyCode != 229')
  if (buttons.length) tests.push(`(${buttons.map((b) => `$event.button === ${BUTTONS[b]}`).join(' || ')})`)
  // .exact: the system keys held are exactly those written (none, when none is)
  for (const s of SYSTEM) if (keys.includes(s)) tests.push(`$event.${s}Key`)
    else if (keys.includes('exact')) tests.push(`!$event.${s}Key`)
  if (keys.includes('self')) tests.push('$event.target === __cl_el')
  let code = tests.length ? `if (!(${tests.join(' && ')})) return; ` : ''
  if (keys.includes('once')) code += 'if (__cl_done) return; __cl_done = true; '
  if (keys.includes('prevent')) code += '$event.preventDefault(); '
  if (keys.includes('stop')) code += '$event.stopPropagation(); '
  return code
}

// #832: (window:resize) listens on the element for an event of that name. What to write instead, or null.
// #2219: on <body> (or <frameset>), window's own events never fire either: only its on… attributes forward to window
export function targetWarning(type: string, tag?: string): string | null {
  if ((tag === 'body' || tag === 'frameset') && WINDOW_HANDLERS.has(type.toLowerCase())) {
    return `(${type}) on <${tag}> never fires: the browser sends ${type} to window, not to <${tag}>. Add the listener to window in the script, see https://clarusjs.com/guide/events#the-window-and-the-document`
  }
  const m = /^(window|document):/i.exec(type)
  if (!m) return null
  const target = m[1]!.toLowerCase()
  return `(${type}) never fires: it listens on this element. Add the listener to ${target} in the script, see https://clarusjs.com/guide/events#the-window-and-the-document`
}

// HTMLElementEventMap's names (lib.dom), plus media ones: what an HTML or SVG element can get from the browser.
const DOM_EVENTS = new Set(('abort animationcancel animationend animationiteration animationstart auxclick beforeinput beforematch beforetoggle blur cancel canplay canplaythrough change click close command compositionend compositionstart compositionupdate contextlost contextmenu contextrestored copy cuechange cut dblclick drag dragend dragenter dragleave dragover dragstart drop durationchange emptied ended error focus focusin focusout formdata fullscreenchange fullscreenerror gotpointercapture input invalid keydown keypress keyup load loadeddata loadedmetadata loadstart lostpointercapture mousedown mouseenter mouseleave mousemove mouseout mouseover mouseup paste pause play playing pointercancel pointerdown pointerenter pointerleave pointermove pointerout pointerover pointerrawupdate pointerup progress ratechange reset resize scroll scrollend securitypolicyviolation seeked seeking select selectionchange selectstart slotchange stalled submit suspend timeupdate toggle touchcancel touchend touchmove touchstart transitioncancel transitionend transitionrun transitionstart volumechange waiting wheel ' +
  'encrypted waitingforkey enterpictureinpicture leavepictureinpicture search').split(' '))

// #2220: window's handlers, which <body> takes as on… attributes (WHATWG §8.1.8.2)
const WINDOW_HANDLERS = new Set('afterprint beforeprint beforeunload hashchange languagechange message messageerror offline online pagehide pagereveal pageshow pageswap popstate rejectionhandled storage unhandledrejection unload'.split(' '))
/** @internal Whether `on${type}` is an event handler attribute (#2220). */
export const handlerAttr = (type: string): boolean => DOM_EVENTS.has(type) || WINDOW_HANDLERS.has(type)

// Edits from a to b: a letter added, dropped, changed, or two swapped (inptu → input).
function distance(a: string, b: string): number {
  let before: number[] = [], row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1))
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) next[j] = Math.min(next[j]!, before[j - 2]! + 1)
    }
    before = row
    row = next
  }
  return row[b.length]!
}

// #832: the DOM event a name on an HTML element likely misspells ((clik), (onclick), (keyDown)), or null: a known name,
// or one far from all of them, taken for a custom event ((rate), (cl:dismiss)).
// ponytail: closeness by edit distance (1, or 2 for names of 6+ letters); a custom event that close to a DOM name is
// reported too (a clarusjs-ignore comment silences it).
export function misspeltEvent(type: string): string | null {
  if (DOM_EVENTS.has(type)) return null
  const lower = type.toLowerCase()
  if (DOM_EVENTS.has(lower)) return lower
  if (lower.startsWith('on') && DOM_EVENTS.has(lower.slice(2))) return lower.slice(2)
  return closest(lower, DOM_EVENTS)
}

/** The name in `names` closest to `word`: within 1 edit, or 2 for words of 6+ letters. */
export function closest(word: string, names: Iterable<string>, max?: number): string | null {
  let best: string | null = null, least = max !== undefined ? max + 1 : word.length >= 6 ? 3 : 2
  for (const name of names) {
    const d = distance(word, name)
    if (d < least) { least = d; best = name }
  }
  return best
}
