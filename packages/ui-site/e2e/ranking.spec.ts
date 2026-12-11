// A ranking table (/test/ranking): a keyed @for of <tr> rows reranked by keyboard, by pointer drag and by a typed
// rank, and a row deleted. At 100, 1,000 and 5,000 rows, with the CPU slowed 4x, each action must keep the ranks and
// focus right, and answer within its budget: the Event Timing API's duration (input to the next paint).
//
// Budgets (4x CPU, room for a slower CI runner): 100 rows, 150 ms a rerank, 250 ms a delete; 1,000 rows, 250 ms a
// rerank, 900 ms a delete. Measured locally: 100 rows 24-80 ms; 1,000 rows 24-112 ms reranks, 270-320 ms delete. CI
// runners measured deletes at 168 ms (100 rows) and 616 ms (1,000), unchanged code: a delete's budget is about 1.5x those CI
// times (3x local), so it catches a large regression, not a small one. A delete costs most
// because moving focus after it makes Chromium restyle every row then (about 1.1 s at 5,000 rows, whenever it runs);
// the framework's own work is ~8 us a row. 5,000 rows is checked for correctness only: there the browser's style work
// dominates, and the answer is a virtual list (#843).
import { expect, test, type Page } from '@playwright/test'

type Took = { ms: number; longTasks: number; longest: number }

/** Runs `act` and measures it: the slowest event's input-to-paint duration, and long tasks while it ran. */
async function measure(page: Page, act: () => Promise<void>): Promise<Took> {
  await page.evaluate(() => {
    const w = window as unknown as { __perf: { events: number[]; tasks: number[] }; __obs: PerformanceObserver[] }
    w.__obs?.forEach((o) => o.disconnect())
    w.__perf = { events: [], tasks: [] }
    const events = new PerformanceObserver((l) => { for (const e of l.getEntries()) w.__perf.events.push(e.duration) })
    events.observe({ type: 'event', durationThreshold: 16 } as PerformanceObserverInit)
    const tasks = new PerformanceObserver((l) => { for (const e of l.getEntries()) w.__perf.tasks.push(e.duration) })
    tasks.observe({ type: 'longtask' })
    w.__obs = [events, tasks]
  })
  await act()
  // two frames, then the observers' queued entries
  return page.evaluate(() => new Promise<Took>((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => {
    const w = window as unknown as { __perf: { events: number[]; tasks: number[] } }
    done({ ms: Math.round(Math.max(0, ...w.__perf.events)), longTasks: w.__perf.tasks.length, longest: Math.round(Math.max(0, ...w.__perf.tasks)) })
  }, 50)))))
}

const ranks = (page: Page) => page.locator('tbody tr').evaluateAll((trs) => trs.slice(0, 6).map((tr) => `${tr.querySelector('[data-rank]')!.textContent}:${tr.getAttribute('data-id')}`))
const results: Record<string, Record<string, Took>> = {}
const budgets: Record<number, { rerank: number; delete: number } | undefined> = { 100: { rerank: 150, delete: 250 }, 1000: { rerank: 250, delete: 900 } }

for (const n of [100, 1000, 5000]) {
  test(`ranking ${n} rows: rerank by keyboard, drag and typed rank, then delete`, async ({ page }) => {
    test.setTimeout(180_000)
    await page.goto('/test/ranking')
    await page.locator('cl-island[data-cl-ready]').first().waitFor({ state: 'attached' })
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
    const r: Record<string, Took> = (results[n] = {})

    r.render = await measure(page, () => page.locator(`[data-size="${n}"]`).click())
    await expect(page.locator('tbody tr')).toHaveCount(n)

    // Keyboard: pick up row 1, three places down, drop. It ends 4th, keeps focus, and every rank follows.
    await page.locator('tr[data-id="1"]').focus()
    r.pickUp = await measure(page, () => page.keyboard.press('Space'))
    r.keyMove = await measure(page, async () => { for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown') })
    r.keyDrop = await measure(page, () => page.keyboard.press('Space'))
    expect(await ranks(page)).toEqual(['1:2', '2:3', '3:4', '4:1', '5:5', '6:6'])
    await expect(page.locator('tr[data-id="1"]')).toBeFocused()

    // A typed rank: item 6 to rank 1.
    const box = page.locator('tr[data-id="6"] input')
    await box.fill('1')
    r.typedRank = await measure(page, () => box.press('Enter'))
    expect(await ranks(page)).toEqual(['1:6', '2:2', '3:3', '4:4', '5:1', '6:5'])

    // Pointer drag: item 5 (rank 6) up above the first row.
    const from = (await page.locator('tr[data-id="5"]').boundingBox())!
    const to = (await page.locator('tbody tr').first().boundingBox())!
    await page.mouse.move(from.x + 40, from.y + from.height / 2)
    await page.mouse.down()
    await page.mouse.move(from.x + 40, from.y + from.height / 2 - 10, { steps: 3 })
    await page.mouse.move(to.x + 40, to.y + 2, { steps: 8 })
    r.dragDrop = await measure(page, () => page.mouse.up())
    expect((await ranks(page))[0]).toBe('1:5')

    // Delete the row at rank 3: ranks close up, focus goes to the row now 3rd.
    const third = await page.locator('tbody tr').nth(2).getAttribute('data-id')
    const fourth = await page.locator('tbody tr').nth(3).getAttribute('data-id')
    r.delete = await measure(page, () => page.locator('tbody tr').nth(2).locator('[data-delete]').click())
    await expect(page.locator('tbody tr')).toHaveCount(n - 1)
    await expect(page.locator(`tr[data-id="${third}"]`)).toHaveCount(0)
    await expect(page.locator('tbody tr').nth(2)).toHaveAttribute('data-id', fourth!)
    await expect(page.locator('tbody tr').nth(2).locator('[data-delete]')).toBeFocused()
    expect(await page.locator('tbody tr').last().locator('[data-rank]').textContent()).toBe(String(n - 1))
    console.log(`RANKING ${n} ${JSON.stringify(r)}`)
    const budget = budgets[n]
    if (budget) {
      for (const k of ['pickUp', 'keyMove', 'keyDrop', 'typedRank', 'dragDrop'] as const) expect.soft(r[k]!.ms, `${k} at ${n} rows`).toBeLessThanOrEqual(budget.rerank)
      expect.soft(r.delete!.ms, `delete at ${n} rows`).toBeLessThanOrEqual(budget.delete)
    }
  })
}
