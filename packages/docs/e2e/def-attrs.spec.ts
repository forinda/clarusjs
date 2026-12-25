// #825 P5: defAttrs<'input'>() puts what a parent passes on the inner <input>, not on the component's root.
import { expect, test } from '@playwright/test'

test('#825 P5: a labeled input takes the page\'s input attributes on its <input>', async ({ page }) => {
  await page.goto('/guide/components')
  const demo = page.locator('#def-attrs-demo')
  const input = demo.getByLabel('Email')
  await expect(input).toHaveAttribute('type', 'email')
  await expect(input).toHaveAttribute('autocomplete', 'email')
  await expect(input).toHaveAttribute('placeholder', 'you@example.com')
  await expect(input).toHaveAttribute('required', '')
  await expect(input).toHaveAccessibleDescription('We never share it.')
  await expect(demo.locator('.labeled-input')).not.toHaveAttribute('type', /.*/)
  await expect(demo.locator('.labeled-input')).not.toHaveAttribute('placeholder', /.*/)
})
