// Calendar grid (#1215): the keys of a month of days (WAI-ARIA's date grid), shared by a calendar, a range calendar
// and a date picker. Days are 'YYYY-MM-DD' strings, worked out in UTC so no time zone or daylight saving shifts one.
// The app renders the month (each day's cell carrying data-date) and says which day the keys are on; this works out
// where a key goes, has the app show that day's month, then focuses its cell. Picking stays the app's (a click, or
// Enter and Space on a button). Not in the package's index: import '@clarusjs/ui-primitives/calendar-grid.js'.

/** What calendarGrid() reads on each key, so getters keep it current. */
export interface CalendarGridOptions {
  /** The day the keys are on ('YYYY-MM-DD'). */
  focus: () => string
  /** The keys moved to this day: show it (its month, when it's another), then its cell gets focus. */
  onFocus: (iso: string) => void
  /** The first day of the week, for Home and End: 0 Sunday … 6 Saturday. */
  firstDay?: number
  /** The earliest day the keys go to ('YYYY-MM-DD'). */
  min?: string
  /** The latest day the keys go to ('YYYY-MM-DD'). */
  max?: string
}

const pad = (n: number) => String(n).padStart(2, '0')
const iso = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
const date = (s: string) => new Date(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)))

/** The day `days` later (or earlier). */
export function addDays(day: string, days: number): string {
  const d = date(day)
  d.setUTCDate(d.getUTCDate() + days)
  return iso(d)
}

/** The day `months` later (or earlier); a day the target month doesn't have becomes its last (Jan 31 + 1 = Feb 28). */
export function addMonths(day: string, months: number): string {
  const d = date(day)
  const n = d.getUTCDate()
  d.setUTCDate(1)
  d.setUTCMonth(d.getUTCMonth() + months)
  d.setUTCDate(Math.min(n, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()))
  return iso(d)
}

/**
 * The keys of a date grid on `grid` (a <table>, or any element holding the days' cells, each with data-date):
 * ← → a day (mirrored right to left), ↑ ↓ a week, PageUp / PageDown a month (with Shift a year), Home / End the
 * week's first and last day, kept within min and max. Each calls onFocus with the day, then focuses its cell once
 * it's rendered.
 * @returns Stops it.
 * @example
 * <table [use]="(el) => calendarGrid(el, { focus: () => focus, onFocus: (day) => (focus = day) })">…</table>
 * @see https://clarusjs.com/guide/ui-primitives#the-others
 */
export function calendarGrid(grid: HTMLElement, options: CalendarGridOptions): () => void {
  const keydown = (event: KeyboardEvent) => {
    const from = options.focus()
    const back = (date(from).getUTCDay() - (options.firstDay ?? 0) + 7) % 7
    const side = grid.closest('[dir]')?.getAttribute('dir') === 'rtl' ? -1 : 1
    const year = event.shiftKey ? 12 : 1
    const moves: Record<string, () => string> = {
      ArrowLeft: () => addDays(from, -side),
      ArrowRight: () => addDays(from, side),
      ArrowUp: () => addDays(from, -7),
      ArrowDown: () => addDays(from, 7),
      PageUp: () => addMonths(from, -year),
      PageDown: () => addMonths(from, year),
      Home: () => addDays(from, -back),
      End: () => addDays(from, 6 - back),
    }
    const move = moves[event.key]
    if (!move) return
    event.preventDefault()
    let to = move()
    if (options.min && to < options.min) to = options.min
    if (options.max && to > options.max) to = options.max
    options.onFocus(to)
    requestAnimationFrame(() => grid.querySelector<HTMLElement>(`[data-date="${to}"]`)?.focus())
  }
  grid.addEventListener('keydown', keydown)
  return () => grid.removeEventListener('keydown', keydown)
}
