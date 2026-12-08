import { expect, test, type Locator, type Page } from '@playwright/test'

async function expectViewport(page: Page) {
  const dimensions = await page.evaluate(() => ({
    viewport: window.innerWidth, document: document.documentElement.scrollWidth,
  }))
  expect(dimensions.document).toBeLessThanOrEqual(dimensions.viewport)
}

async function expectContrast(locator: Locator) {
  const ratio = await locator.evaluate((element) => {
    const ctx = document.createElement('canvas').getContext('2d')!
    const luminance = (color: string) => {
      ctx.fillStyle = color
      ctx.fillRect(0, 0, 1, 1)
      return Array.from(ctx.getImageData(0, 0, 1, 1).data.slice(0, 3))
        .map((value) => value / 255).map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
        .reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0)
    }
    const style = getComputedStyle(element)
    const background = (node: Element): string => {
      const color = getComputedStyle(node).backgroundColor
      return color === 'rgba(0, 0, 0, 0)' && node.parentElement ? background(node.parentElement) : color
    }
    const pair = [luminance(style.color), luminance(background(element))].sort((a, b) => b - a)
    return (pair[0] + 0.05) / (pair[1] + 0.05)
  })
  expect(ratio).toBeGreaterThanOrEqual(4.5)
}

async function expectFocusRing(locator: Locator, color: string) {
  await expect(locator).toBeFocused()
  await expect(locator).toHaveCSS('outline-width', '3px')
  await expect(locator).toHaveCSS('outline-offset', '2px')
  await expect(locator).toHaveCSS('outline-color', color)
}

for (const width of [1440, 1280, 768, 390]) {
  test(`keyboard, contrast and workspace navigation at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/')
    const username = page.getByRole('textbox', { name: 'Tên đăng nhập' })
    const password = page.getByLabel('Mật khẩu', { exact: true })
    const login = page.getByRole('button', { name: 'Đăng nhập', exact: true })
    await expect(password).toHaveAttribute('type', 'password')
    await expectViewport(page)
    await page.keyboard.press('Tab')
    await expectFocusRing(username, 'rgb(29, 78, 216)')
    await expectContrast(login)
    await login.hover()
    await expectContrast(login)

    await username.fill('dev1')
    await password.fill('releasepass-demo')
    await password.press('Enter')
    await expect(page.getByRole('heading', { name: 'Tổng quan' })).toBeVisible()
    await expect(page.locator('header').filter({ has: page.getByLabel('Dự án', { exact: true }) })).toHaveCSS('height', '72px')
    const sidebar = page.locator('aside.workspace-sidebar')
    if (width < 768) {
      await expect(sidebar).toBeHidden()
      const trigger = page.getByRole('button', { name: 'Mở điều hướng' })
      await trigger.focus()
      await page.keyboard.press('Enter')
      const drawer = page.getByRole('dialog', { name: 'ReleasePass' })
      await expect(drawer).toBeVisible()
      await expectFocusRing(drawer.getByRole('button', { name: 'Đóng' }), 'rgb(94, 234, 212)')
      await page.keyboard.press('Escape')
      await expect(drawer).toBeHidden()
      await expect(trigger).toBeFocused()
      await page.keyboard.press('Enter')
    } else {
      await expect(sidebar).toHaveCSS('width', width === 768 ? '72px' : '240px')
      await expect(sidebar).toHaveCSS('background-color', 'rgb(15, 23, 42)')
      await sidebar.getByRole('link', { name: 'ReleasePass' }).focus()
      await page.keyboard.press('Tab')
      await expectFocusRing(sidebar.getByRole('link', { name: 'Tổng quan' }), 'rgb(94, 234, 212)')
    }
    const navigation = page.getByRole('navigation', { name: 'Điều hướng chính' })
    const link = navigation.getByRole('link', { name: 'Kho APK' })
    await expectContrast(link)
    await expectViewport(page)
    await link.click()
    if (width < 768) await expect(page.getByRole('dialog')).toBeHidden()
    const table = page.getByRole('region', { name: 'Danh sách APK' })
    await expect(table.getByRole('columnheader', { name: 'Phiên bản' })).toBeAttached()
    expect(await table.evaluate((element) => element.clientWidth)).toBeLessThan(width)
    await expectViewport(page)
    if (width < 768) await page.getByRole('button', { name: 'Mở điều hướng' }).click()
    await navigation.getByRole('link', { name: 'Yêu cầu phát hành' }).click()
    await page.getByRole('button', { name: 'Tạo yêu cầu' }).click()
    const form = page.getByRole('form', { name: 'Tạo yêu cầu phát hành' })
    await expect(form.getByLabel('Bản APK')).toBeVisible()
    await expect(form.getByRole('button', { name: 'Tiếp tục' })).toBeVisible()
    await expectViewport(page)
  })
}

test('gallery switches to a semantic list on mobile and uses the native confirmation dialog', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 })
  await page.goto('/dev/ui')
  // The gallery is lazy-loaded; the first Vite transform can be slow in a full run.
  await expect(page.getByRole('heading', { name: 'Thư viện giao diện' })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole('list', { name: 'Bản phát hành' })).toBeVisible()
  await expect(page.getByRole('table', { name: 'Bản phát hành' })).toBeHidden()
  await expectContrast(page.getByText('Chữ ký hợp lệ', { exact: true }))
  const trigger = page.getByRole('button', { name: 'Thu hồi thẻ', exact: true })
  await trigger.click()
  const dialog = page.getByRole('dialog', { name: 'Thu hồi thẻ' })
  await expect(dialog).toHaveAccessibleDescription(/Thẻ sẽ mất quyền ký/)
  await expect(dialog.getByRole('button', { name: 'Hủy' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(trigger).toBeFocused()
  await expectViewport(page)
})

test('account menu opens accessible details and changes the password in mock mode', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Tên đăng nhập').fill('dev1')
  await page.getByLabel('Mật khẩu', { exact: true }).fill('releasepass-demo')
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Tổng quan' })).toBeVisible()

  await page.locator('summary').filter({ hasText: 'Tài khoản' }).click()
  const account = page.getByRole('button', { name: 'Thông tin tài khoản' })
  await account.click()
  const info = page.getByRole('dialog', { name: 'Thông tin tài khoản' })
  await expect(info.getByText('dev1')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(account).toBeFocused()

  await page.getByRole('link', { name: 'Đổi mật khẩu' }).click()
  await expect(page).toHaveURL(/\/change-password$/)
  const current = page.getByLabel('Mật khẩu hiện tại', { exact: true })
  const next = page.getByLabel('Mật khẩu mới', { exact: true })
  const confirm = page.getByLabel('Xác nhận mật khẩu mới', { exact: true })
  await expect(current).toHaveAttribute('type', 'password')
  await expect(next).toHaveAttribute('type', 'password')
  await expect(confirm).toHaveAttribute('type', 'password')
  await page.getByRole('button', { name: 'Hiện mật khẩu hiện tại' }).click()
  await expect(current).toHaveAttribute('type', 'text')
  await next.focus()
  await expect(current).toHaveAttribute('type', 'password')
  await current.fill('wrong-password')
  await next.fill('releasepass-updated')
  await confirm.fill('releasepass-updated')
  await page.getByRole('button', { name: 'Lưu mật khẩu' }).click()
  await expect(current).toHaveAccessibleDescription('Mật khẩu hiện tại không đúng.')
  await current.fill('releasepass-demo')
  await page.getByRole('button', { name: 'Lưu mật khẩu' }).click()
  await expect(page.getByText('Các phiên khác đã bị đăng xuất.', { exact: false })).toBeVisible()
  await page.locator('summary').filter({ hasText: 'Tài khoản' }).click()
  await page.getByRole('button', { name: 'Đăng xuất' }).click()
  await page.getByLabel('Tên đăng nhập').fill('dev1')
  await page.getByLabel('Mật khẩu', { exact: true }).fill('releasepass-updated')
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Tổng quan' })).toBeVisible()
})

test('backend outage leaves previously loaded data visible and recovers through the retry action', async ({ page }) => {
  await page.addInitScript(() => {
    let offline = false
    const fetchOnline = window.fetch.bind(window)
    window.addEventListener('mock-backend-offline', () => { offline = true })
    window.addEventListener('mock-backend-online', () => { offline = false })
    window.fetch = (input, init) => {
      if (offline && typeof input === 'string' && input === '/api/health') {
        return Promise.reject(new TypeError('Offline fixture'))
      }
      return fetchOnline(input, init)
    }
  })
  await page.goto('/')
  await page.getByLabel('Tên đăng nhập').fill('dev1')
  await page.getByLabel('Mật khẩu', { exact: true }).fill('releasepass-demo')
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click()
  const heading = page.getByRole('heading', { name: 'Tổng quan' })
  await expect(heading).toBeVisible()
  await page.evaluate(() => window.dispatchEvent(new Event('mock-backend-offline')))
  const banner = page.getByText('Mất kết nối máy chủ.', { exact: false })
  await expect(banner).toBeVisible({ timeout: 16_000 })
  await expect(heading).toBeVisible()
  await expect(page.getByRole('region', { name: 'Yêu cầu phát hành' })).toBeVisible()
  await page.locator('summary').filter({ hasText: 'Tài khoản' }).click()
  await page.getByRole('link', { name: 'Đổi mật khẩu' }).click()
  await expect(page.getByRole('button', { name: 'Lưu mật khẩu' })).toBeDisabled()
  await page.getByRole('link', { name: 'Tổng quan' }).click()
  await page.evaluate(() => window.dispatchEvent(new Event('mock-backend-online')))
  await page.getByRole('button', { name: 'Tải lại', exact: true }).click()
  await expect(banner).toBeHidden()
  await expect(heading).toBeVisible()
})
