// #825 P1: class and style forms on a component tag ([class.x], [style.--x]) reach its root and follow the island's
// state; the parent's scoped rule for the toggled class matches it.
import { expect, test } from '@playwright/test'

test('#825 P1: [class.featured] and [style.--edge] on a component tag follow the island\'s state', async ({ page }) => {
  await page.goto('/guide/styles')
  const demo = page.locator('#class-forms-demo')
  await expect(demo.locator('cl-island')).toHaveAttribute('data-cl-ready', '')
  const card = demo.locator('.tone-card')
  await expect(card).toHaveClass(/\bnote\b/)
  await expect(card).not.toHaveClass(/\bfeatured\b/)
  await demo.getByRole('button', { name: 'Feature it' }).click()
  await expect(card).toHaveClass(/\bnote\b.*\bfeatured\b|\bfeatured\b.*\bnote\b/)
  await expect(card).toHaveCSS('border-left-width', '6px')
  await expect(card).toHaveCSS('background-color', 'rgb(255, 248, 220)') // the parent's scoped .featured rule
  // the card's own :scope rule sets its border: a parent's rule for the same property needs to be more specific than
  // .featured to win, as the guide says (the nearer scope wins a tie)
  await expect(card).toHaveCSS('border-top-color', 'rgb(218, 165, 32)')
  await expect(card).toContainText('A card, featured')
  await demo.getByRole('button', { name: 'Feature it' }).click()
  await expect(card).not.toHaveClass(/\bfeatured\b/)
  await expect(card).toHaveCSS('border-left-width', '1px')
})
