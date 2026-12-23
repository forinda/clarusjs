// #1197: avatar, grid-effect and editor examples in a real screen: who a document is shared with and a comment thread
// (avatar), a launch hero and an empty dashboard (grid effect), a support reply and a release note (editor).
import { expect, test } from '@playwright/test'

const demo = async (page: import('@playwright/test').Page, path: string, name: string) => {
  await page.goto(path)
  const d = page.locator(`[class*="${name}-demo"]`).first()
  await page.locator(`cl-island[c="${name}-demo"][data-cl-ready]`).or(page.locator('cl-island[data-cl-ready]', { has: d })).first().waitFor({ state: 'attached' })
  return d
}

test('avatar shared and comments: four named avatars, then how many more; a broken picture shows initials', async ({ page }) => {
  await page.goto('/components/avatar')
  const shared = page.locator('[class*="avatar-shared-demo"]').first()
  const stack = shared.getByRole('list', { name: 'Shared with 6 people' })
  await expect(stack.getByRole('img')).toHaveCount(4)
  await expect(stack.getByRole('img', { name: 'Dana Mwangi' })).toBeVisible()
  await expect(stack.getByRole('listitem').last()).toHaveText('+2')
  await expect(stack.getByRole('listitem').last()).toHaveAttribute('aria-label', 'and 2 more: Esther Njeri, Farid Hassan')
  const thread = page.locator('[class*="avatar-comments-demo"]').first()
  await expect(thread.getByRole('listitem')).toHaveCount(3)
  const grace = thread.getByRole('listitem').nth(1).locator('[data-part="avatar"]')
  await expect(grace).toHaveAttribute('data-state', 'error') // the picture failed: its initials instead
  await expect(grace).toContainText('GH')
})

test('grid effect hero and empty: the effect follows the pointer, and the buttons on top still take the click', async ({ page }) => {
  const hero = await demo(page, '/components/grid-effect', 'grid-effect-hero')
  // in view first: the pointer moves in viewport coordinates; and the effect's own island wired
  await hero.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await page.locator('cl-island[data-cl-ready]', { has: hero.locator('[data-part="grid-effect"]') }).last().waitFor({ state: 'attached' })
  const box = (await hero.boundingBox())!
  await page.mouse.move(box.x + 4, box.y + 4)
  for (let i = 0; i < 6; i++) await page.mouse.move(box.x + box.width / 2 + i * 6, box.y + box.height / 3)
  await expect(hero.locator('[data-part="grid-effect"][data-active]')).toBeAttached()
  await hero.getByRole('button', { name: 'Join the beta' }).click()
  await expect(hero.getByRole('status')).toHaveText("You're on the list. We'll write when the beta opens.")
  const empty = page.locator('[class*="grid-effect-empty-demo"]').first()
  await empty.scrollIntoViewIfNeeded()
  const connect = empty.getByRole('button', { name: 'Connect a repository' })
  await connect.click()
  await expect(empty.getByRole('button', { name: 'Connecting…' })).toBeDisabled()
})

test('editor reply and release note: Ctrl+Enter sends the reply and clears it; Publish is off while blank; the count follows', async ({ page }) => {
  const reply = await demo(page, '/components/editor', 'editor-reply')
  await reply.getByRole('textbox', { name: 'Reply' }).click()
  await expect(reply.locator('[contenteditable=true]')).toBeFocused()
  await page.keyboard.type('Sorry about the lid, a new one is on its way.')
  await page.keyboard.press('ControlOrMeta+Enter')
  await expect(reply.getByRole('status')).toHaveText('Reply sent: Amina gets it by email.')
  await expect(reply.locator('[contenteditable=true]')).toHaveText('')
  const note = page.locator('[class*="editor-release-demo"]').first()
  await note.getByRole('textbox', { name: 'Release note for 2.4' }).click()
  await expect(note.locator('[contenteditable=true]')).toBeFocused()
  await expect(note.getByRole('button', { name: 'Publish' })).toBeDisabled() // blank: nothing to publish
  await page.keyboard.type('Faster builds.')
  await expect(note.locator('[data-part=count]')).toHaveText('14/280')
  await note.getByRole('button', { name: 'Publish' }).click()
  await expect(note.getByRole('status')).toHaveText('Published to the changelog (1).')
})
