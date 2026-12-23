// #1197: the Form examples do what a real form does with the value: a search box and a delivery city (autocomplete),
// recipients and a tag filter (chip input), notification settings and access rights (checkbox group), a basket and
// a price range (number field). Lists are worked with the keyboard (a pointer waits on a list still settling).
import { expect, test } from '@playwright/test'

const ready = async (page: import('@playwright/test').Page, path: string, name: string) => {
  await page.goto(path)
  await page.locator(`cl-island[c="${name}-demo"][data-cl-ready]`).waitFor({ state: 'attached' })
  return page.locator(`[class*="${name}-demo"]`).first()
}

test('autocomplete search: a suggestion or any text searches; the results are the pages that match', async ({ page }) => {
  const d = await ready(page, '/components/autocomplete', 'autocomplete-search')
  const box = d.getByRole('combobox', { name: 'Search the docs' })
  await box.fill('deploy')
  await d.getByRole('button', { name: 'Search' }).press('Enter')
  await expect(d.locator('.out')).toHaveText('2 pages for “deploy”')
  await expect(d.getByRole('list', { name: 'Results' }).getByRole('listitem')).toHaveText(['Deploying to Netlify', 'Deploying to Cloudflare'])
  await box.fill('sig')
  await box.press('ArrowDown')
  await box.press('Enter')
  await expect(box).toHaveValue('Signals')
  await d.getByRole('button', { name: 'Search' }).press('Enter')
  await expect(d.locator('.out')).toHaveText('1 page for “Signals”')
  await box.fill('zzz')
  await d.getByRole('button', { name: 'Search' }).press('Enter')
  await expect(d.locator('.out')).toHaveText('No pages for “zzz”')
})

test('autocomplete delivery city: a listed city gives its delivery time; another is still taken, with a note', async ({ page }) => {
  const d = await ready(page, '/components/autocomplete', 'autocomplete-address')
  const box = d.getByRole('combobox', { name: 'Delivery city' })
  await expect(d.locator('.out')).toHaveText('Type a city to see the delivery time.')
  await box.pressSequentially('Mom')
  await expect(box).toHaveValue('Mombasa')
  await box.press('Enter')
  await expect(d.locator('.out')).toHaveText('Delivered to Mombasa in 2–3 days.')
  await box.fill('Lagos')
  await expect(d.locator('.out')).toHaveText("We don't list Lagos yet: we'll email a delivery date.")
})

test('chip input recipients: a bad address is refused with a reason; Send needs someone and empties the field', async ({ page }) => {
  const d = await ready(page, '/components/chip-input', 'chip-input-recipients')
  const field = d.getByRole('textbox', { name: 'To' })
  await field.fill('grace')
  await field.press('Enter')
  await expect(d.getByRole('alert')).toHaveText('“grace” isn\'t an email address.')
  await field.fill('grace@example.com')
  await field.press('Enter')
  await expect(d.getByRole('alert')).toHaveCount(0)
  await d.getByRole('button', { name: 'Send' }).click()
  await expect(d.locator('.out')).toHaveText('Sent to 2 people.')
  await expect(d.getByRole('button', { name: 'Send' })).toBeDisabled()
})

test('chip input tag filter: the posts shown carry every tag; removing one widens the list', async ({ page }) => {
  const d = await ready(page, '/components/chip-input', 'chip-input-filter')
  const field = d.getByRole('textbox', { name: 'Posts tagged' })
  await expect(d.locator('.out')).toHaveText('3 of 6 posts')
  await field.fill('layout')
  await field.press('Enter')
  await expect(d.locator('.out')).toHaveText('2 of 6 posts')
  await field.fill('forms')
  await field.press('Enter')
  await expect(d.getByRole('list', { name: 'Posts' })).toHaveText('No post has all of these tags.')
  await field.press('Backspace')
  await expect(d.locator('.out')).toHaveText('2 of 6 posts')
})

test('checkbox group notifications: Save is on only once something changed, then says what is saved', async ({ page }) => {
  const d = await ready(page, '/components/checkbox-group', 'checkbox-group-notify')
  const save = d.getByRole('button', { name: 'Save' })
  await expect(save).toBeDisabled()
  await expect(d.locator('.out')).toHaveText('You hear about replies by email.')
  await d.getByRole('checkbox', { name: 'Push notification' }).check()
  await expect(d.locator('.out')).toHaveText('Not saved')
  await save.click()
  await expect(d.locator('.out')).toHaveText('You hear about replies by email and push.')
  await d.getByRole('checkbox', { name: 'Every channel' }).click() // mixed → every channel
  await expect(d.getByRole('checkbox', { name: 'Text message' })).toBeChecked()
  await d.getByRole('checkbox', { name: 'Every channel' }).click() // all → none
  await save.click()
  await expect(d.locator('.out')).toHaveText("You won't hear about replies.")
})

test('checkbox group access: Edit keeps View on, and the sentence says what the teammate may do', async ({ page }) => {
  const d = await ready(page, '/components/checkbox-group', 'checkbox-group-access')
  await expect(d.locator('.out')).toHaveText('Grace can view and comment on the project.')
  await d.getByRole('checkbox', { name: 'Edit (includes View)' }).check()
  await expect(d.getByRole('checkbox', { name: 'View', exact: true })).toBeDisabled()
  await expect(d.locator('.out')).toHaveText('Grace can view, comment on, and edit the project.')
  await d.getByRole('checkbox', { name: 'Edit (includes View)' }).uncheck()
  await d.getByRole('checkbox', { name: 'View', exact: true }).uncheck()
  await d.getByRole('checkbox', { name: 'Comment' }).uncheck()
  await expect(d.locator('.out')).toHaveText('Grace has no access to the project.')
})

test('number field basket: quantities stay within stock and the total follows', async ({ page }) => {
  const d = await ready(page, '/components/number-field', 'number-field-cart')
  await expect(d.locator('.out')).toHaveText('€49.00')
  const tee = d.getByRole('spinbutton', { name: 'T-shirt (3 in stock)' })
  await tee.press('ArrowUp')
  await tee.press('ArrowUp')
  await tee.press('ArrowUp')
  await expect(tee).toHaveValue('3')
  await expect(d.locator('.out')).toHaveText('€99.00')
  await d.getByRole('spinbutton', { name: 'Mug (6 in stock)' }).fill('')
  await d.getByRole('spinbutton', { name: 'Mug (6 in stock)' }).blur()
  await expect(d.locator('.out')).toHaveText('€75.00')
})

test('number field price range: From and To narrow the list, and either can be left empty', async ({ page }) => {
  const d = await ready(page, '/components/number-field', 'number-field-range')
  await expect(d.locator('.out')).toHaveText('3 of 5 bikes')
  const to = d.getByRole('spinbutton', { name: 'To (€)' })
  await to.fill('')
  await to.blur()
  await expect(d.locator('.out')).toHaveText('4 of 5 bikes')
  const from = d.getByRole('spinbutton', { name: 'From (€)' })
  await from.fill('3000')
  await from.blur()
  await expect(d.getByRole('list', { name: 'Bikes' })).toHaveText('No bike in that range.')
})

test('date field stay: check-out follows check-in, and the nights and price follow both', async ({ page }) => {
  const d = await ready(page, '/components/date-field', 'date-field-stay')
  await expect(d.locator('.out')).toHaveText('3 nights · €360')
  const out = d.getByRole('group', { name: 'Check-out' })
  await out.getByRole('spinbutton', { name: 'day' }).focus()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await expect(d.locator('.out')).toHaveText('1 night · €120')
  await page.keyboard.press('ArrowDown')
  await expect(d.locator('[data-part="date-field"]').nth(1)).toHaveAttribute('data-invalid', '')
  await expect(d.locator('.out')).toHaveText('Check-out has to be after check-in.')
})

test('date field due: due in so many days, due today, overdue, or no date', async ({ page }) => {
  const d = await ready(page, '/components/date-field', 'date-field-due')
  await expect(d.locator('.out')).toHaveText('Due in 4 days')
  await d.getByRole('group', { name: 'Due' }).getByRole('spinbutton', { name: 'day' }).focus()
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowDown')
  await expect(d.locator('.out')).toHaveText('Due today')
  await page.keyboard.press('ArrowDown')
  await expect(d.locator('.out')).toHaveText('Overdue by 1 day')
  await d.getByRole('button', { name: 'No due date' }).click()
  await expect(d.locator('.out')).toHaveText('No due date')
})

test('time field hours: how long the shop is open, or that it would close first', async ({ page }) => {
  const d = await ready(page, '/components/time-field', 'time-field-hours')
  await expect(d.locator('.out')).toHaveText('Open 8 h 30 min a day')
  await d.getByRole('group', { name: 'Closes' }).getByRole('spinbutton', { name: 'hour' }).focus()
  await page.keyboard.type('08')
  await expect(d.locator('.out')).toHaveText('It closes before it opens.')
})

test('time field zones: the call in Nairobi, and the same moment in London and New York', async ({ page }) => {
  const d = await ready(page, '/components/time-field', 'time-field-zones')
  await expect(d.locator('.out')).toHaveText(['13:00', '08:00'])
  await d.getByRole('group', { name: 'Call starts (Nairobi)' }).getByRole('spinbutton', { name: 'hour' }).focus()
  await page.keyboard.type('06')
  await expect(d.locator('.out')).toHaveText(['03:00', '22:00 (the day before)'])
})

test('range slider filter: the two thumbs narrow the hotels listed', async ({ page }) => {
  const d = await ready(page, '/components/range-slider', 'range-slider-filter')
  await expect(d.locator('.out')).toHaveText('3 of 5 hotels')
  await d.getByRole('slider', { name: 'Highest' }).focus()
  await page.keyboard.press('End')
  await expect(d.locator('.out')).toHaveText('4 of 5 hotels')
  await d.getByRole('slider', { name: 'Lowest' }).focus()
  await page.keyboard.press('Home')
  await expect(d.locator('.out')).toHaveText('5 of 5 hotels')
})

test('range slider reading: text size and line spacing apply to the passage as they move', async ({ page }) => {
  const d = await ready(page, '/components/range-slider', 'range-slider-reading')
  const passage = d.locator('.passage')
  await expect(passage).toHaveCSS('font-size', '16px')
  await d.getByRole('slider', { name: 'Text size (px)' }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(passage).toHaveCSS('font-size', '18px')
  await d.getByRole('slider', { name: 'Line spacing' }).focus()
  await page.keyboard.press('End')
  await expect(passage).toHaveCSS('line-height', '36px')
})

test('otp verify: a wrong code is cleared with a reason; the right one verifies', async ({ page }) => {
  const d = await ready(page, '/components/otp-input', 'otp-input-verify')
  const field = d.getByLabel('Code from the text message')
  await field.pressSequentially('123456')
  await expect(d.getByRole('alert')).toHaveText("That code doesn't match. Try again.")
  await expect(field).toHaveValue('')
  await field.pressSequentially('424242')
  await expect(d.getByRole('status')).toHaveText('Phone verified.')
})

test('otp backup: a backup code takes eight digits; either way signs in', async ({ page }) => {
  const d = await ready(page, '/components/otp-input', 'otp-input-backup')
  await d.getByRole('button', { name: 'Use a backup code instead' }).click()
  const backup = d.getByLabel('Backup code')
  await expect(d.locator('[data-part="otp-cell"]')).toHaveCount(8)
  await backup.pressSequentially('12345678')
  await expect(d.getByRole('status')).toHaveText('Signed in with a backup code.')
})
