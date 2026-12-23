// #1197: the Data and Panel examples in a real screen: account settings and billing (tabs), a FAQ and an order
// summary (collapsible), plans and invoices (table), moving a file and a help centre (tree), results and orders
// (pagination).
import { expect, test } from '@playwright/test'

const ready = async (page: import('@playwright/test').Page, path: string, name: string) => {
  await page.goto(path)
  await page.locator(`cl-island[c="${name}-demo"][data-cl-ready]`).waitFor({ state: 'attached' })
  return page.locator(`[class*="${name}-demo"]`).first()
}

test('tabs settings: a tab with unsaved changes says so; Save saves that tab only', async ({ page }) => {
  const d = await ready(page, '/components/tabs', 'tabs-settings')
  await d.getByRole('textbox', { name: 'Display name' }).fill('Ada King')
  await expect(d.getByRole('tab', { name: 'Profile •' })).toBeVisible()
  await d.getByRole('tab', { name: 'Email' }).press('Enter')
  await d.getByRole('tab', { name: 'Profile •' }).click()
  await expect(d.getByRole('textbox', { name: 'Display name' })).toHaveValue('Ada King')
  await d.getByRole('button', { name: 'Save profile' }).click()
  await expect(d.getByRole('tab', { name: 'Profile', exact: true })).toBeVisible()
  await expect(d.locator('.out')).toHaveText('Profile saved.')
})

test('tabs billing: the yearly tab shows yearly prices and the line under it follows', async ({ page }) => {
  const d = await ready(page, '/components/tabs', 'tabs-billing')
  await expect(d.locator('.out')).toHaveText('Billed every month. Cancel any time.')
  await d.getByRole('tab', { name: 'Monthly' }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(d.getByRole('tabpanel')).toContainText('Team €290 a year')
  await expect(d.locator('.out')).toHaveText('Billed once a year. Team saves €58.')
})

test('collapsible faq and summary: native details, the first open, the total seen folded', async ({ page }) => {
  await page.goto('/components/collapsible')
  const faq = page.locator('[class*="collapsible-faq-demo"]').first()
  await expect(faq.locator('details')).toHaveCount(3)
  await expect(faq.locator('details').first()).toHaveAttribute('open', '')
  await faq.getByText('Do you offer refunds?').click()
  await expect(faq.getByText('Within 14 days')).toBeVisible()
  const sum = page.locator('[class*="collapsible-summary-demo"]').first()
  await expect(sum.locator('summary')).toContainText('€61.00')
  await expect(sum.getByRole('list', { name: 'Order' })).toBeHidden()
})

test('table plans and invoices: row headers, words for ✓ and –, badges and a total', async ({ page }) => {
  await page.goto('/components/table')
  const plans = page.getByRole('table', { name: 'Plans compared' })
  await expect(plans.getByRole('rowheader')).toHaveCount(5)
  await expect(plans.getByRole('row', { name: /Single sign-on/ }).getByRole('cell')).toHaveText(['–Not included', '✓Included'])
  const inv = page.getByRole('table', { name: 'Invoices, March' })
  await expect(inv.locator('tfoot td')).toHaveText('€3,830.00')
  await expect(inv.locator('[data-part="badge"]')).toHaveText(['Paid', 'Due', 'Overdue'])
})

test('tree move: picking a folder names it on Move; Move says where it went', async ({ page }) => {
  const d = await ready(page, '/components/tree', 'tree-move')
  await expect(d.getByRole('button', { name: 'Move' })).toBeDisabled()
  await d.getByRole('treeitem', { name: 'Letters' }).click()
  await d.getByRole('button', { name: 'Move to Letters' }).click()
  await expect(d.locator('.out')).toHaveText('Moved to Documents/Letters.')
  await d.getByRole('treeitem', { name: 'Finance' }).focus()
  await page.keyboard.press('ArrowRight')
  await d.getByRole('treeitem', { name: '2026' }).focus()
  await page.keyboard.press('Enter')
  await expect(d.getByRole('button', { name: 'Move to 2026' })).toBeEnabled()
})

test('tree help: an article picked shows in the pane; a topic opens', async ({ page }) => {
  const d = await ready(page, '/components/tree', 'tree-help')
  await expect(d.locator('.pane')).toHaveText('Pick a topic to read it here.')
  await d.getByRole('treeitem', { name: 'Two-step sign-in' }).click()
  await expect(d.locator('.pane h4')).toHaveText('Two-step sign-in')
  await d.getByRole('treeitem', { name: /^Billing/ }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(d.getByRole('treeitem', { name: 'Download invoices' })).toBeVisible()
})

test('pagination results and orders: the count above, the current page marked, two navigations told apart', async ({ page }) => {
  await page.goto('/components/pagination')
  await expect(page.locator('[class*="pagination-results-demo"] .count')).toHaveText('Showing 21–30 of 94 results for “guide”')
  await expect(page.getByRole('navigation', { name: 'Result pages' }).locator('[aria-current="page"]')).toHaveText('3')
  await expect(page.getByRole('navigation', { name: 'Order pages' }).locator('[aria-current="page"]')).toHaveText('2')
})
