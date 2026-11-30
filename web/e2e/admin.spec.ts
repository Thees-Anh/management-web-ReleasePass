import { expect, test, type Page } from '@playwright/test'

async function login(page: Page, username: string) {
  await page.goto('/')
  await page.getByLabel('Tên đăng nhập').fill(username)
  await page.getByLabel('Mật khẩu').fill('releasepass-demo')
  const response = page.waitForResponse((entry) => entry.url().endsWith('/api/auth/login') && entry.ok())
  await page.getByRole('button', { name: 'Đăng nhập' }).click()
  await expect(page.getByRole('heading', { name: 'Tổng quan' })).toBeVisible()
  return (await (await response).json() as { token: string }).token
}

function nav(page: Page, name: string) {
  return page.getByRole('navigation', { name: 'Điều hướng chính' }).getByRole('link', { name, exact: true })
}

test('blocks every Phase 5 route and admin API for a non-admin', async ({ page }) => {
  const token = await login(page, 'dev1')
  for (const path of ['/admin/users', '/admin/projects', '/admin/environments', '/admin/cards', '/admin/audit']) {
    await page.evaluate((url) => {
      history.pushState(null, '', url)
      dispatchEvent(new PopStateEvent('popstate'))
    }, path)
    await expect(page.getByRole('heading', { name: '403 — Không có quyền truy cập' })).toBeVisible()
  }
  const status = await page.evaluate(async (value) => Promise.all(['/api/users', '/api/runners', '/api/audit-events'].map(async (path) =>
    (await fetch(path, { headers: { Authorization: 'Bearer ' + value } })).status)), token)
  expect(status).toEqual([403, 403, 403])
})

test('creates users and a project, protects the current account, and assigns independent roles', async ({ page }) => {
  const dummyPassword = 'example-admin-test-password'
  await login(page, 'admin')
  await nav(page, 'Người dùng').click()
  const users = page.getByRole('region', { name: 'Danh sách tài khoản' })
  await expect(users.getByRole('row').filter({ hasText: 'Tài khoản hiện tại' })
    .getByRole('button', { name: 'Vô hiệu hóa' })).toHaveCount(0)
  const create = page.getByRole('form', { name: 'Tạo tài khoản' })
  await expect(create.getByRole('checkbox')).toHaveCount(0)
  await create.getByLabel('Tên đăng nhập').fill('phase5-user')
  await create.getByLabel('Mật khẩu').fill(dummyPassword)
  await create.getByRole('button', { name: 'Tạo tài khoản' }).click()
  const created = users.getByRole('row').filter({ hasText: 'phase5-user' })
  await expect(created.getByText('Người dùng', { exact: true })).toBeVisible()
  await created.getByRole('button', { name: 'Vô hiệu hóa' }).click()
  await expect(created.getByText('Đã vô hiệu hóa')).toBeVisible()
  await created.getByRole('button', { name: 'Kích hoạt' }).click()
  await expect(created.getByText('Đang hoạt động')).toBeVisible()

  await nav(page, 'Dự án và phân quyền').click()
  const project = page.getByRole('form', { name: 'Tạo dự án' })
  await project.getByLabel('Tên dự án').fill('P5-Demo')
  await project.getByRole('button', { name: 'Tạo dự án' }).click()
  await page.getByLabel('Dự án', { exact: true }).selectOption({ label: 'P5-Demo' })
  const grant = page.getByRole('form', { name: 'Gán vai trò' })
  for (const role of ['DEVELOPER', 'APPROVER']) {
    await grant.getByLabel('Tài khoản').selectOption({ label: 'phase5-user' })
    await grant.getByLabel('Vai trò').selectOption(role)
    await grant.getByRole('button', { name: 'Gán vai trò' }).click()
    await expect(page.getByRole('button', { name: `Gỡ ${role} của phase5-user` })).toBeVisible()
  }
  await page.getByRole('button', { name: 'Gỡ DEVELOPER của phase5-user' }).click()
  await expect(page.getByRole('button', { name: 'Gỡ DEVELOPER của phase5-user' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Gỡ APPROVER của phase5-user' })).toBeVisible()
})

test('registers and binds a runner, removes the token on close, and validates device serial', async ({ page }) => {
  const access = await login(page, 'admin')
  await nav(page, 'Môi trường và runner').click()
  const policy = page.getByRole('form', { name: 'Chính sách APK' })
  await policy.getByLabel('Package name').fill('com.releasepass.phase5')
  const savePolicy = page.waitForResponse((entry) => entry.url().endsWith('/apk-policy') && entry.request().method() === 'PUT')
  await policy.getByRole('button', { name: 'Lưu chính sách' }).click()
  expect((await savePolicy).ok()).toBe(true)
  await expect(policy.getByLabel('Package name')).toHaveValue('com.releasepass.phase5')

  const environment = page.getByRole('form', { name: 'Thêm môi trường' })
  await environment.getByLabel('Tên môi trường').fill('release-test')
  await environment.getByRole('button', { name: 'Thêm môi trường' }).click()
  await expect(page.getByLabel('Môi trường quản trị').locator('option:checked')).toHaveText('release-test')
  const device = page.getByRole('form', { name: 'Thêm thiết bị' })
  await device.getByLabel('Tên thiết bị').fill('Thiết bị thử')
  await device.getByLabel('Serial').fill('physical-123')
  expect(await device.getByLabel('Serial').evaluate((input: HTMLInputElement) => input.validity.patternMismatch)).toBe(true)
  await device.getByLabel('Serial').fill('emulator-5558')
  await device.getByRole('button', { name: 'Thêm thiết bị' }).click()
  const binding = page.getByRole('form', { name: 'Gán runner cho Thiết bị thử' })
  await expect(binding).toBeVisible()

  const runner = page.getByRole('form', { name: 'Đăng ký runner' })
  await runner.getByLabel('Tên runner').fill('Phase 5 Runner')
  const response = page.waitForResponse((entry) => entry.url().endsWith('/api/runners') && entry.request().method() === 'POST')
  await runner.getByRole('button', { name: 'Đăng ký runner' }).click()
  const { token, id } = await (await response).json() as { token: string; id: string }
  const dialog = page.getByRole('dialog', { name: 'Token runner' })
  await expect(dialog.getByRole('button', { name: 'Sao chép token runner' })).toBeVisible()
  await expect(dialog.locator('code').filter({ hasText: token })).toHaveCount(1)
  await dialog.getByRole('button', { name: 'Đóng' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('code').filter({ hasText: token })).toHaveCount(0)

  await binding.getByLabel('Runner').selectOption({ label: 'Phase 5 Runner' })
  const bound = page.waitForResponse((entry) => entry.url().endsWith('/runner') && entry.request().method() === 'POST')
  await binding.getByRole('button', { name: 'Gán runner' }).click()
  expect(await (await bound).json()).toMatchObject({ runner_id: id })
  const safe = await page.evaluate(async ({ access, token }) => {
    const headers = { Authorization: 'Bearer ' + access }
    const bodies = await Promise.all(['/api/runners', '/api/audit-events'].map(async (path) => (await fetch(path, { headers })).text()))
    return bodies.every((body) => !body.includes(token))
  }, { access, token })
  expect(safe).toBe(true)
})

test('edits card policy, revokes online, and filters the audit record', async ({ page }) => {
  await login(page, 'admin')
  await nav(page, 'Thẻ và chính sách').click()
  await page.getByRole('button', { name: 'Xem thẻ' }).first().click()
  const card = page.getByRole('region', { name: 'Chi tiết thẻ' })
  await expect(card.getByRole('region', { name: 'Public key theo phiên bản' })).toBeVisible()
  const pin = card.getByRole('form', { name: 'Chu kỳ PIN' })
  await pin.getByLabel('Số ngày hiệu lực PIN').fill('366')
  expect(await pin.getByLabel('Số ngày hiệu lực PIN').evaluate((input: HTMLInputElement) => input.validity.rangeOverflow)).toBe(true)
  await pin.getByLabel('Số ngày hiệu lực PIN').fill('90')
  const policy = page.waitForResponse((entry) => entry.url().endsWith('/pin-policy'))
  await pin.getByRole('button', { name: 'Lưu chu kỳ PIN' }).click()
  expect(await (await policy).json()).toMatchObject({ pin_validity_days: 90 })

  await card.getByRole('button', { name: 'Thu hồi thẻ' }).click()
  const revoke = page.getByRole('dialog', { name: 'Thu hồi thẻ' })
  await revoke.getByRole('button', { name: 'Xác nhận thu hồi' }).click()
  await expect(revoke.getByText('Nhập lý do.')).toBeVisible()
  await revoke.getByLabel('Lý do').fill('Thu hồi thẻ thử nghiệm')
  const response = page.waitForResponse((entry) => entry.url().endsWith('/revoke') && entry.ok())
  await revoke.getByRole('button', { name: 'Xác nhận thu hồi' }).click()
  const trace = (await response).headers()['x-correlation-id']
  await expect(card.getByText('Đã thu hồi trên hệ thống', { exact: true })).toBeVisible()
  await expect(card.getByText('Chưa xác nhận', { exact: true })).toBeVisible()
  await expect(card.getByText('Đã ghi vào thẻ', { exact: true })).toHaveCount(0)

  await nav(page, 'Audit').click()
  await page.getByLabel('Người thực hiện').fill('admin')
  await page.getByLabel('Đối tượng').fill('card')
  await page.getByLabel('Mã tra cứu', { exact: true }).fill(trace)
  const audit = page.getByRole('region', { name: 'Sự kiện audit' })
  await expect(audit.getByText('card.revoke')).toBeVisible()
  await expect(audit.getByRole('row')).toHaveCount(2)
  await page.getByLabel('Từ ngày').fill('2099-01-01')
  await expect(page.getByText('Không có sự kiện phù hợp.')).toBeVisible()
})
