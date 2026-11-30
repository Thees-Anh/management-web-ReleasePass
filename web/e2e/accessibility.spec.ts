import { expect, test, type Page } from '@playwright/test'

async function expectViewport(page: Page) {
  const dimensions = await page.evaluate(() => ({
    viewport: window.innerWidth, document: document.documentElement.scrollWidth,
  }))
  expect(dimensions.document).toBeLessThanOrEqual(dimensions.viewport)
}

for (const width of [768, 1280]) {
  test(`acceptance verifies labels, keyboard focus, contrast and ${width}px layout`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/')
    const username = page.getByRole('textbox', { name: 'Tên đăng nhập' })
    const password = page.getByLabel('Mật khẩu', { exact: true })
    const login = page.getByRole('button', { name: 'Đăng nhập', exact: true })
    await expect(username).toBeVisible()
    await expect(password).toHaveAttribute('type', 'password')
    await expectViewport(page)
    await page.keyboard.press('Tab')
    await expect(username).toBeFocused()
    expect(await username.evaluate((input) => parseFloat(getComputedStyle(input).outlineWidth))).toBeGreaterThanOrEqual(2)

    const contrast = await login.evaluate((button) => {
      const ctx = document.createElement('canvas').getContext('2d')!
      const luminance = (color: string) => {
        ctx.fillStyle = color
        ctx.fillRect(0, 0, 1, 1)
        return Array.from(ctx.getImageData(0, 0, 1, 1).data.slice(0, 3))
          .map((value) => value / 255).map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
          .reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0)
      }
      const style = getComputedStyle(button)
      const pair = [luminance(style.color), luminance(style.backgroundColor)].sort((a, b) => b - a)
      return (pair[0] + 0.05) / (pair[1] + 0.05)
    })
    expect(contrast).toBeGreaterThanOrEqual(4.5)

    await username.fill('dev1')
    await password.fill('releasepass-demo')
    await password.press('Enter')
    await expect(page.getByRole('heading', { name: 'Tổng quan' })).toBeVisible()
    const navigation = page.getByRole('navigation', { name: 'Điều hướng chính' })
    await expect(navigation).toBeVisible()
    await expectViewport(page)
    await navigation.getByRole('link', { name: 'Kho APK' }).click()
    const table = page.getByRole('region', { name: 'Danh sách APK' })
    await expect(table.getByRole('columnheader', { name: 'SHA-256 APK' })).toBeVisible()
    expect(await table.evaluate((element) => element.clientWidth)).toBeLessThan(width)
    await expectViewport(page)
    await navigation.getByRole('link', { name: 'Yêu cầu phát hành' }).click()
    await page.getByRole('button', { name: 'Tạo yêu cầu' }).click()
    const form = page.getByRole('form', { name: 'Tạo yêu cầu phát hành' })
    await expect(form.getByLabel('Bản APK')).toBeVisible()
    await expect(form.getByLabel('Lý do')).toBeVisible()
    await expectViewport(page)
  })
}
