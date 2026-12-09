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
  for (const path of ['/admin/users', '/admin/projects', '/admin/environments', '/admin/cards', '/admin/cards/new', '/admin/audit']) {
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

test('creates an account, assigns Approver in P2 and checks the new account menu', async ({ page }) => {
  const username = 'phase5-user'
  const password = 'example-admin-test-password'
  await login(page, 'admin')
  await nav(page, 'Người dùng').click()
  await page.getByRole('link', { name: 'Xem chi tiết admin', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Vô hiệu hóa' })).toHaveCount(0)
  await page.getByRole('link', { name: 'Về danh sách người dùng' }).click()
  await page.getByRole('button', { name: 'Tạo tài khoản', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Tạo tài khoản' })
  const create = dialog.getByRole('form', { name: 'Tạo tài khoản' })
  await create.getByLabel('Tên đăng nhập').fill(username)
  await create.getByLabel('Mật khẩu').fill(password)
  await create.getByRole('button', { name: 'Tạo tài khoản' }).click()
  await dialog.getByRole('link', { name: 'Gán vào dự án' }).click()

  const grant = page.getByRole('form', { name: 'Gán vai trò' })
  await grant.getByLabel('Dự án đích').selectOption({ label: 'P2-Other' })
  await grant.getByLabel('Vai trò').selectOption('APPROVER')
  await grant.getByRole('button', { name: 'Gán vai trò' }).click()
  await expect(grant.getByRole('status')).toContainText('P2-Other')
  await grant.getByRole('button', { name: 'Xác nhận', exact: true }).click()
  const roles = page.getByRole('region', { name: 'Vai trò theo dự án' })
  await expect(roles.getByRole('row').filter({ hasText: 'P2-Other' })).toContainText('APPROVER')

  const account = page.getByRole('form', { name: 'Trạng thái tài khoản' })
  await account.getByRole('button', { name: 'Vô hiệu hóa' }).click()
  await account.getByRole('button', { name: 'Xác nhận', exact: true }).click()
  await expect(account.getByRole('button', { name: 'Kích hoạt' })).toBeVisible()
  await account.getByRole('button', { name: 'Kích hoạt' }).click()
  await account.getByRole('button', { name: 'Xác nhận', exact: true }).click()
  await expect(account.getByRole('button', { name: 'Vô hiệu hóa' })).toBeVisible()

  await page.locator('summary').filter({ hasText: 'Tài khoản' }).click()
  await page.getByRole('button', { name: 'Đăng xuất' }).click()
  await page.getByLabel('Tên đăng nhập').fill(username)
  await page.getByLabel('Mật khẩu').fill(password)
  await page.getByRole('button', { name: 'Đăng nhập' }).click()
  await expect(page.getByRole('combobox', { name: 'Dự án', exact: true }).locator('option:checked')).toHaveText(/P2-Other/)
  await expect(nav(page, 'Chờ duyệt')).toBeVisible()
  await expect(nav(page, 'Hạn mức ký')).toBeVisible()
  await expect(nav(page, 'Người dùng')).toHaveCount(0)
  await expect(nav(page, 'Kho APK')).toHaveCount(0)
})

test('creates a grant for an active owner with a Vietnamese deadline', async ({ page }) => {
  await login(page, 'admin')
  await nav(page, 'Cấp hạn mức').click()
  await expect(page.getByText('Số dư chỉ tăng sau khi chủ thẻ ký nhận')).toBeVisible()
  const card = page.getByLabel('Chủ thẻ', { exact: true })
  await card.selectOption({ index: 1 })
  await expect(card.locator('option:checked')).toHaveText(/appr1 · Card ID/)
  const form = page.getByRole('form', { name: 'Tạo khoản cấp' })
  await form.getByLabel('Số lượt ký').fill('12')
  await form.getByLabel('Lý do').fill('Cấp hạn mức kiểm thử Admin')
  await form.getByLabel('Hạn nhận · giờ Việt Nam').fill('2099-06-01T10:00')
  const response = page.waitForResponse((entry) => entry.url().endsWith('/quota-grants') && entry.request().method() === 'POST')
  await form.getByRole('button', { name: 'Tạo khoản cấp' }).click()
  const saved = await response
  expect(saved.ok()).toBe(true)
  expect(saved.request().postDataJSON()).toMatchObject({
    amount: '12', claim_expires_at: Date.parse('2099-06-01T03:00:00Z') / 1000,
  })
  await expect(form.getByText(/Đã tạo khoản chờ nhận/)).toBeVisible()
  await expect(page.getByRole('row').filter({ hasText: 'Cấp hạn mức kiểm thử Admin' })).toContainText('appr1')
})

test('registers and binds a runner, removes the token on close, and validates device serial', async ({ page }) => {
  const access = await login(page, 'admin')
  await nav(page, 'Dự án & thành viên').click()
  await page.getByRole('link', { name: 'P1-Demo', exact: true }).click()
  await page.getByRole('tab', { name: 'Chính sách APK' }).click()
  const policy = page.getByRole('form', { name: 'Chính sách APK' })
  await policy.getByLabel('Package name').fill('com.releasepass.phase5')
  const savePolicy = page.waitForResponse((entry) => entry.url().endsWith('/apk-policy') && entry.request().method() === 'PUT')
  await policy.getByRole('button', { name: 'Lưu chính sách' }).click()
  expect((await savePolicy).ok()).toBe(true)
  await expect(policy.getByLabel('Package name')).toHaveValue('com.releasepass.phase5')

  await nav(page, 'Cấu hình triển khai').click()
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
  await nav(page, 'Quản lý thẻ').click()
  await page.getByRole('button', { name: /Xem chi tiết/ }).first().click()
  const card = page.getByRole('region', { name: 'Chi tiết thẻ' })
  await card.getByRole('tab', { name: 'Chính sách' }).click()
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
  await expect(card.getByText('Backend đã thu hồi', { exact: true })).toBeVisible()
  await expect(card.getByText('Chưa xác nhận', { exact: true })).toBeVisible()
  await expect(card.getByText('Đã ghi thu hồi xuống thẻ', { exact: true })).toBeVisible()

  await page.getByRole('dialog').getByRole('button', { name: 'Đóng' }).click()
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

async function startEnrollment(page: Page, username: string) {
  const access = await login(page, 'admin')
  await page.evaluate(async ({ access, username }) => {
    const headers = { Authorization: 'Bearer ' + access, 'Content-Type': 'application/json' }
    const users = await fetch('/api/users', {
      method: 'POST', headers, body: JSON.stringify({ username, password: 'releasepass-demo' }),
    })
    if (!users.ok) throw new Error('Could not create test owner')
    const user = await users.json() as { id: string }
    const projects = await (await fetch('/api/projects', { headers })).json() as { id: string }[]
    const assignment = await fetch(`/api/projects/${projects[0].id}/members`, {
      method: 'POST', headers, body: JSON.stringify({ user_id: user.id, role: 'APPROVER' }),
    })
    if (!assignment.ok) throw new Error('Could not assign test owner')
  }, { access, username })
  await nav(page, 'Quản lý thẻ').click()
  await page.getByRole('link', { name: 'Cấp thẻ mới' }).click()
  await page.getByLabel('Tài khoản Approver').selectOption({ label: username })
  await expect(page.getByText('Tài khoản Approver chưa có thẻ đang hoạt động.')).toBeVisible()
  await page.getByRole('button', { name: 'Tiếp tục' }).click()
  await expect(page.getByRole('heading', { name: 'Thẻ giả lập' })).toBeVisible()
  return page.frameLocator('iframe[title="Dịch vụ thẻ ReleasePass"]')
}

test('issues a card, reconciles with backend, and opens photo recovery after a partial success', async ({ page }) => {
  const frame = await startEnrollment(page, 'wizard-owner')
  await expect(frame.getByText('Bridge giả lập — chỉ dùng dev')).toBeVisible()
  await frame.getByRole('button', { name: 'Tạo ảnh trống' }).click()
  await frame.getByRole('button', { name: 'Đặt vào đầu đọc và đọc danh tính' }).click()
  await page.getByRole('button', { name: 'Tiếp tục' }).click()
  await expect(page.getByRole('heading', { name: 'Hồ sơ' })).toBeVisible()
  await page.getByLabel('Họ tên').fill('Người kiểm thử')
  await page.getByLabel('Mã nhân viên').fill('RP-TEST')
  await page.getByLabel('Đơn vị').fill('Kiểm thử')
  await page.getByLabel('Ảnh hồ sơ').setInputFiles({
    name: 'portrait.png', mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAAdklEQVR4nO3UMQ7AIAgFUAfv6FU8bHcv4eDQpa2C30YCJiR/5b9BMFy1iCY44MA7MaeYkwhwVz+zE+jbcWMOUO2goQ3w7YihDZz/BryBzNo4tA+zNGLsszsTEFxT5IynDAng7bwxBlbbGUMD+NdOGQ6YBPZuUQNGHc8hO2gmvAAAAABJRU5ErkJggg==', 'base64'),
  })
  await expect(page.getByRole('img', { name: 'Xem trước ảnh đã tối ưu' })).toBeVisible()
  await page.getByRole('button', { name: 'Tiếp tục' }).click()
  await expect(page.getByRole('heading', { name: 'PIN & cấp thẻ' })).toBeVisible()
  await page.getByRole('button', { name: 'Mở dịch vụ cấp thẻ' }).click()
  await expect(page.locator('input[type=password]')).toHaveCount(0)
  await frame.getByLabel('Mô phỏng lỗi lưu ảnh').check()
  const verified = page.waitForResponse((response) => /\/api\/cards\/[^/]+$/.test(response.url()) && response.ok()
    && response.request().method() === 'GET')
  await frame.getByRole('button', { name: 'Cấp thẻ — mô phỏng completed' }).click()
  expect(await (await verified).json()).toMatchObject({ status: 'ACTIVE' })
  await expect(page.getByRole('heading', { name: 'Kết quả' })).toBeVisible()
  await expect(page.getByText('Đã cấp thẻ; chưa lưu được ảnh')).toBeVisible()
  await page.getByRole('link', { name: 'Cập nhật ảnh' }).click()
  const drawer = page.getByRole('dialog')
  await expect(drawer.getByRole('tab', { name: 'Hồ sơ & ảnh' })).toHaveAttribute('aria-selected', 'true')
  await expect(drawer.getByLabel('Mã nhân viên')).toHaveValue('RP-TEST')
  await expect(drawer.getByLabel('Mã nhân viên')).toHaveAttribute('readonly')
  await drawer.getByLabel('Đơn vị').fill('Phát hành')
  await drawer.getByRole('button', { name: 'Xem trước thay đổi' }).click()
  await expect(drawer.getByText('Kiểm thử', { exact: true })).toBeVisible()
  const created = page.waitForResponse((response) => response.url().endsWith('/profile-changes') && response.ok())
  await drawer.getByRole('button', { name: 'Tạo phiên sửa hồ sơ' }).click()
  const change = await created
  expect(change.request().postDataJSON().fields).not.toHaveProperty('employee_code')
  const { id } = await change.json() as { id: string }
  await expect(drawer.getByText('Chờ chủ thẻ xác nhận PIN')).toBeVisible()

  await drawer.getByRole('button', { name: 'Đóng' }).click()
  await page.locator('summary').filter({ hasText: 'Tài khoản' }).click()
  await page.getByRole('button', { name: 'Đăng xuất' }).click()
  await page.evaluate((changeId) => {
    history.pushState(null, '', '/my-profile?' + new URLSearchParams({ change: changeId }))
    dispatchEvent(new PopStateEvent('popstate'))
  }, id)
  await page.getByLabel('Tên đăng nhập').fill('wizard-owner')
  await page.getByLabel('Mật khẩu').fill('releasepass-demo')
  await page.getByRole('button', { name: 'Đăng nhập' }).click()
  await expect(page.getByRole('heading', { name: 'Xác nhận sửa hồ sơ' })).toBeVisible()
  await page.getByRole('button', { name: 'Mở dịch vụ xác nhận PIN' }).click()
  await frame.getByRole('button', { name: 'Xác nhận PIN — mô phỏng completed' }).click()
  await expect(page.getByText('Đã áp dụng thay đổi hồ sơ')).toBeVisible()
  await nav(page, 'Thẻ của tôi').click()
  await page.getByRole('button', { name: 'Kết nối thẻ', exact: true }).click()
  await frame.getByRole('button', { name: 'Đặt vào đầu đọc và đọc danh tính' }).click()
  await expect(page.getByText('Lượt nhập PIN còn lại: 3')).toBeVisible()
  await page.getByRole('tab', { name: 'PIN & bảo mật' }).click()
  await page.getByRole('button', { name: 'Đổi PIN', exact: true }).click()
  const pin = frame.getByRole('button', { name: 'Mô phỏng đổi PIN' })
  await expect(pin).toBeDisabled()
  await frame.getByRole('button', { name: 'Kết nối thẻ', exact: true }).click()
  await pin.click()
  await expect(page.locator('[aria-live="polite"]').filter({ hasText: 'Đã đổi PIN' })).toBeVisible()
  await expect(page.locator('input[type=password]')).toHaveCount(0)
})

test('locked card stops enrollment before PIN and announces the reason', async ({ page }) => {
  const frame = await startEnrollment(page, 'wizard-locked-owner')
  await frame.getByRole('button', { name: 'Mô phỏng thẻ khóa' }).click()
  await expect(page.locator('[aria-live="polite"]').filter({ hasText: 'Thẻ đã khóa.' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Tiếp tục' })).toBeDisabled()
  await expect(page.getByRole('heading', { name: 'PIN & cấp thẻ' })).toHaveCount(0)
})

test('blocks a card belonging to a different owner before the PIN step', async ({ page }) => {
  const frame = await startEnrollment(page, 'wizard-other-owner')
  const image = frame.getByLabel('Ảnh Oracle')
  await image.selectOption({ label: await image.locator('option').filter({ hasText: 'đã cấp cho appr1' }).textContent() ?? '' })
  await frame.getByRole('button', { name: 'Đặt vào đầu đọc và đọc danh tính' }).click()
  await expect(page.getByText(/Sai chủ thẻ/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Tiếp tục' })).toBeDisabled()
  await frame.getByRole('button', { name: 'Mô phỏng sai chủ thẻ' }).click()
  await expect(page.getByText(/Sai chủ thẻ/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Tiếp tục' })).toBeDisabled()
  await expect(page.getByRole('link', { name: 'Xem chi tiết thẻ' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'PIN & cấp thẻ' })).toHaveCount(0)
  await expect(page.locator('input[type=password]')).toHaveCount(0)
})
