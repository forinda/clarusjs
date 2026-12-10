// @vitest-environment happy-dom
// #1215: a date grid's keys (WAI-ARIA's): day, week, month, year, the week's ends; right to left; min and max.
import { afterEach, expect, test } from 'vitest'
import { addDays, addMonths, calendarGrid } from '../src/calendar-grid.ts'

afterEach(() => { document.body.innerHTML = '' })

function grid(start: string, options: { firstDay?: number, min?: string, max?: string } = {}) {
  document.body.innerHTML = '<div id="wrap"><table></table></div>'
  const table = document.querySelector('table')!
  let focus = start
  const moved: string[] = []
  const stop = calendarGrid(table, { ...options, focus: () => focus, onFocus: (day) => { focus = day; moved.push(day) } })
  const press = (key: string, shiftKey = false) => {
    table.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true }))
    return focus
  }
  return { table, press, moved, stop }
}

test('date arithmetic in UTC: days across months and years; months keep the day, or the month\'s last', () => {
  expect(addDays('2024-02-28', 1)).toBe('2024-02-29')
  expect(addDays('2024-12-31', 1)).toBe('2025-01-01')
  expect(addDays('2024-03-01', -1)).toBe('2024-02-29')
  expect(addMonths('2024-01-31', 1)).toBe('2024-02-29')
  expect(addMonths('2023-01-31', 1)).toBe('2023-02-28')
  expect(addMonths('2024-03-15', -14)).toBe('2023-01-15')
})

test('arrows a day and a week; PageUp/PageDown a month, with Shift a year; Home/End the week\'s ends', () => {
  const { press } = grid('2024-03-13') // a Wednesday
  expect(press('ArrowRight')).toBe('2024-03-14')
  expect(press('ArrowLeft')).toBe('2024-03-13')
  expect(press('ArrowDown')).toBe('2024-03-20')
  expect(press('ArrowUp')).toBe('2024-03-13')
  expect(press('PageDown')).toBe('2024-04-13')
  expect(press('PageUp', true)).toBe('2023-04-13')
  expect(press('Home')).toBe('2023-04-09') // Sunday
  expect(press('End')).toBe('2023-04-15')
  expect(press('x')).toBe('2023-04-15') // not a key it uses
})

test('the week can start on Monday; right to left, ← is the next day; min and max bound the keys', () => {
  expect(grid('2024-03-13', { firstDay: 1 }).press('Home')).toBe('2024-03-11')
  const { press } = grid('2024-03-13', { min: '2024-03-10', max: '2024-03-31' })
  document.getElementById('wrap')!.setAttribute('dir', 'rtl')
  expect(press('ArrowLeft')).toBe('2024-03-14')
  expect(press('ArrowUp')).toBe('2024-03-10') // the 7th is before min
  expect(press('PageDown')).toBe('2024-03-31')
})

test('the moved-to day\'s cell gets focus once rendered; a used key is taken from the page; stop removes it', async () => {
  const { table, press, moved, stop } = grid('2024-03-13')
  table.innerHTML = '<tr><td><button data-date="2024-03-14">14</button></td></tr>'
  const event = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true })
  table.dispatchEvent(event)
  expect(event.defaultPrevented).toBe(true)
  await new Promise((r) => requestAnimationFrame(r))
  expect(document.activeElement?.getAttribute('data-date')).toBe('2024-03-14')
  stop()
  press('ArrowRight')
  expect(moved).toEqual(['2024-03-14'])
})
