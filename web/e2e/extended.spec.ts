import { fileURLToPath } from 'node:url'
import { expect, test, type Page } from '@playwright/test'
import { openAssignedRequest, signRequest } from './signing-flow'

async function login(page: Page, username: string) {
  await page.getByLabel('Tên đăng nhập').fill(username)
  await page.getByLabel('Mật khẩu').fill('releasepass-demo')
  await page.getByRole('button', { name: 'Đăng nhập' }).click()
  await expect(page.getByRole('heading', { name: 'Tổng quan' })).toBeVisible()
}
function nav(page: Page, name: string) {
  return page.getByRole('navigation', { name: 'Điều hướng chính' }).getByRole('link', { name, exact: true })
}
async function switchAccount(page: Page, username: string) {
  await page.locator('summary').filter({ hasText: 'Tài khoản' }).click()
  await page.getByRole('button', { name: 'Đăng xuất' }).click()
  await login(page, username)
}

test('phase6 profile uses an authenticated blob and reports a legacy card', async ({ page }) => {
  await page.goto('/')
  await login(page, 'appr1')
  const image = page.getByRole('img', { name: 'Ảnh hồ sơ đã đồng bộ' })
  const photo = page.waitForRequest((request) => request.url().endsWith('/api/me/profile/photo'))
  await nav(page, 'Thẻ của tôi').click()
  await page.getByRole('tab', { name: 'Hồ sơ' }).click()
  await expect(page.getByText('Bản đã đồng bộ')).toBeVisible()
  await expect(page.getByText('Người kiểm duyệt')).toBeVisible()
  await expect(image).toHaveAttribute('src', /^blob:/)
  await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBeGreaterThan(0)
  expect((await (await photo).allHeaders()).authorization).toMatch(/^Bearer /)
  await switchAccount(page, 'multi1')
  await page.getByRole('combobox', { name: 'Dự án', exact: true }).selectOption({ label: 'P2-Other · Approver' })
  await nav(page, 'Thẻ của tôi').click()
  await page.getByRole('tab', { name: 'Hồ sơ' }).click()
  await expect(page.getByRole('alert').getByText('Thẻ cần được nâng cấp.')).toBeVisible()
})

test('phase6 quota preserves decimal precision, pages evidence and receives a grant via the mock bridge', async ({ page }) => {
  await page.goto('/')
  await login(page, 'appr1')
  await nav(page, 'Hạn mức ký').click()
  await expect(page.getByRole('region', { name: 'Số dư đã đối soát' }).getByText('9.007.199.254.740.997', { exact: true })).toBeVisible()
  await page.getByRole('tab', { name: 'Lịch sử' }).click()
  await page.getByRole('tabpanel').getByRole('button', { name: 'Trang sau' }).click()
  await page.getByText('Xem bằng chứng', { exact: true }).click()
  await expect(page.getByText('9007199254741000', { exact: true })).toBeVisible()
  await page.getByRole('tab', { name: 'Chờ nhận' }).click()
  await page.getByRole('button', { name: 'Nhận 10 lượt' }).click()
  const frame = page.frameLocator('iframe[src*="/frame/claim-quota?"]')
  await frame.getByRole('button', { name: 'Kết nối thẻ', exact: true }).click()
  await frame.getByRole('button', { name: 'Mô phỏng xác thực PIN và nhận hạn mức' }).click()
  await expect(page.getByRole('region', { name: 'Số dư đã đối soát' }).getByText('9.007.199.254.741.007', { exact: true })).toBeVisible({ timeout: 12000 })
  await expect(page.getByRole('cell', { name: 'Đã nhận', exact: true })).toBeVisible()
  await switchAccount(page, 'admin_appr')
  await nav(page, 'Hạn mức ký').click()
  await expect(page.getByText('Đã dùng trên thẻ, chờ đối soát.', { exact: true })).toBeVisible()
})

test('phase6 quota admin creates and cancels a pending grant', async ({ page }) => {
  await page.goto('/')
  await login(page, 'admin')
  await nav(page, 'Cấp hạn mức').click()
  await page.getByLabel('Chủ thẻ').selectOption({ index: 1 })
  const form = page.getByRole('form', { name: 'Tạo khoản cấp' })
  await form.getByLabel('Số lượt ký').fill('9007199254740993')
  await form.getByLabel('Lý do').fill('Khoản cấp Phase 6')
  await form.getByLabel('Hạn nhận · giờ Việt Nam').fill('2099-06-01T10:00')
  await form.getByRole('button', { name: 'Tạo khoản cấp' }).click()
  const row = page.getByRole('row').filter({ hasText: 'Khoản cấp Phase 6' })
  await expect(row.getByText('9.007.199.254.740.993')).toBeVisible()
  await row.getByRole('button', { name: 'Hủy khoản cấp' }).click()
  const dialog = page.getByRole('dialog', { name: 'Hủy khoản cấp' })
  await dialog.getByLabel('Lý do').fill('Thu hồi khoản cấp chưa nhận')
  await dialog.getByRole('button', { name: 'Xác nhận hủy' }).click()
  await expect(row.getByText('Đã hủy', { exact: true })).toBeVisible()
  await expect(row.getByRole('button', { name: 'Hủy khoản cấp' })).toHaveCount(0)
})

test('phase6 comparison and verification display independent API checks and reject a changed copy', async ({ page }) => {
  await page.goto('/')
  await login(page, 'dev1')
  await nav(page, 'Yêu cầu phát hành').click()
  await page.getByRole('link', { name: 'Bản phát hành staging' }).click()
  await page.getByRole('link', { name: 'So sánh APK' }).click()
  await expect(page.getByRole('heading', { name: 'Bản đang cài' })).toBeVisible()
  await expect(page.getByText('android.permission.CAMERA', { exact: true })).toBeVisible()
  await expect(page.getByText('android.permission.VIBRATE', { exact: true })).toBeVisible()
  await page.goBack()
  await page.getByRole('link', { name: 'Bằng chứng' }).click()
  const original = page.getByRole('region', { name: 'Kết quả kiểm chứng' })
  await expect(original.getByRole('listitem').filter({ hasText: 'SHA-256 của APK' }).getByText('Đạt', { exact: true })).toBeVisible()
  const path = fileURLToPath(new URL('../../backend/tests/fixtures/apk/app-otherkey.apk', import.meta.url))
  await page.getByLabel('Bản sao APK').setInputFiles(path)
  await page.getByRole('button', { name: 'Kiểm chứng bản sao' }).click()
  const sample = page.getByRole('region', { name: 'Kết quả trên bản sao thử' })
  await expect(sample.getByRole('listitem').filter({ hasText: 'SHA-256 của APK' }).getByText('Không đạt', { exact: true })).toBeVisible()
  await expect(sample.getByText('Chưa đủ điều kiện triển khai')).toBeVisible()
  await page.getByRole('button', { name: 'Tải lại kiểm chứng' }).click()
  await expect(original.getByRole('listitem').filter({ hasText: 'SHA-256 của APK' }).getByText('Đạt', { exact: true })).toBeVisible()
})

async function releaseControl(page: Page) {
  await nav(page, 'Dự án & thành viên').click()
  await page.getByRole('link', { name: 'P1-Demo', exact: true }).click()
  await page.getByRole('tab', { name: 'Phát hành' }).click()
}

async function signDual(page: Page, reason: string) {
  await nav(page, 'Chờ duyệt').click()
  await openAssignedRequest(page, reason)
  await signRequest(page)
}

test('phase6 quorum requires two independent approvers and prepares with the group ID', async ({ page }) => {
  test.setTimeout(65000)
  const reason = 'Cần hai lượt duyệt'
  await page.goto('/')
  await login(page, 'admin')
  await releaseControl(page)
  const policy = page.getByRole('form', { name: 'Chính sách duyệt theo môi trường' })
  await policy.getByLabel('staging').selectOption('2')
  const saved = page.waitForResponse((response) => response.url().endsWith('/approval-policy') && response.request().method() === 'PUT')
  await policy.getByRole('button', { name: 'Lưu chính sách duyệt' }).click()
  expect((await saved).ok()).toBe(true)

  await switchAccount(page, 'dev1')
  await nav(page, 'Yêu cầu phát hành').click()
  await page.getByRole('button', { name: 'Tạo yêu cầu' }).click()
  const draft = page.getByRole('form', { name: 'Tạo yêu cầu phát hành' })
  await draft.getByLabel('Bản APK').selectOption({ label: 'com.releasepass.demo · 1.1.0' })
  await draft.getByRole('button', { name: 'Tiếp tục' }).click()
  await draft.getByLabel('Môi trường').selectOption({ label: 'staging' })
  await draft.getByLabel('Thiết bị').selectOption({ label: 'Android staging · emulator-5554' })
  await draft.locator('select[name=approver_id]').selectOption({ label: 'appr1' })
  await expect(draft.getByLabel('Người duyệt thứ hai').getByRole('option', { name: 'appr1', exact: true })).toHaveCount(0)
  await draft.getByLabel('Người duyệt thứ hai').selectOption({ label: 'appr2' })
  await draft.getByRole('button', { name: 'Tiếp tục' }).click()
  await draft.getByLabel('Lý do').fill(reason)
  await draft.getByRole('button', { name: 'Lưu bản nháp' }).click()
  await page.getByRole('button', { name: 'Gửi duyệt' }).click()
  await expect(page.getByText('0/2 người đã ký')).toBeVisible()

  await switchAccount(page, 'appr1')
  await signDual(page, reason)
  await expect(page.getByText('1/2 người đã ký')).toBeVisible({ timeout: 15000 })
  await expect(page.getByText('Duyệt một phần', { exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Chuẩn bị triển khai' })).toHaveCount(0)
  await switchAccount(page, 'appr2')
  await nav(page, 'Triển khai').click()
  await expect(page.getByText('Nhóm duyệt chưa đủ chữ ký hoặc đã mất hiệu lực.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Chuẩn bị', exact: true })).toBeDisabled()

  await switchAccount(page, 'appr2')
  await nav(page, 'Chờ duyệt').click()
  await expect(page.getByRole('row').filter({ hasText: reason })).toContainText('Đã ký 1/2')
  await openAssignedRequest(page, reason)
  await signRequest(page)
  await expect(page.getByText('2/2 người đã ký')).toBeVisible({ timeout: 15000 })
  await expect(page.getByText('Nhóm duyệt còn hiệu lực')).toBeVisible()

  await switchAccount(page, 'appr2')
  await nav(page, 'Triển khai').click()
  const prepare = page.getByRole('form', { name: 'Chuẩn bị triển khai' })
  await prepare.getByLabel('Lượt duyệt còn hiệu lực').selectOption({ label: reason })
  await prepare.getByLabel('Runner').selectOption({ index: 1 })
  const response = page.waitForResponse((entry) => entry.url().endsWith('/v2/deployments/prepare') && entry.ok())
  await prepare.getByRole('button', { name: 'Chuẩn bị' }).click()
  const prepared = await response
  expect(prepared.request().postDataJSON()).toMatchObject({ approval_group_id: expect.any(String) })
  const { id: jobId } = await prepared.json() as { id: string }
  await expect(page.getByRole('button', { name: 'Triển khai lên Android staging', exact: true })).toBeEnabled()

  await switchAccount(page, 'admin')
  await releaseControl(page)
  await page.getByRole('button', { name: 'Khóa phát hành', exact: true }).click()
  const freeze = page.getByRole('dialog', { name: 'Khóa phát hành' })
  await freeze.getByLabel('Lý do').fill('Dừng nhóm đang chờ triển khai')
  await freeze.getByRole('button', { name: 'Xác nhận' }).click()
  await expect(page.getByText('Dự án đang khóa phát hành', { exact: true })).toBeVisible()
  await nav(page, 'Giám sát triển khai').click()
  await page.getByLabel('Xem lượt triển khai').selectOption(jobId)
  await expect(page.getByRole('region', { name: 'Chi tiết triển khai' }).getByText('Đã hủy', { exact: true })).toBeVisible()
})

test('phase6 freeze blocks submit while allowing draft edit and unlock does not revive the round', async ({ page }) => {
  test.setTimeout(50000)
  const reason = 'Rà soát APK trước phát hành'
  await page.goto('/')
  await login(page, 'admin')
  await releaseControl(page)
  await page.getByRole('button', { name: 'Khóa phát hành', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Khóa phát hành' })
  await dialog.getByRole('button', { name: 'Xác nhận' }).click()
  await expect(dialog.getByText('Nhập lý do.')).toBeVisible()
  await dialog.getByLabel('Lý do').fill(reason)
  await dialog.getByRole('button', { name: 'Xác nhận' }).click()
  await expect(page.getByRole('button', { name: 'Mở khóa phát hành' })).toBeVisible()

  await switchAccount(page, 'dev1')
  await nav(page, 'Kho APK').click()
  await expect(page.getByText(reason, { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Tải APK', exact: true })).toBeEnabled()
  await nav(page, 'Yêu cầu phát hành').click()
  await page.getByRole('link', { name: 'Kiểm tra bản mới' }).click()
  await expect(page.getByText('Dự án đang khóa phát hành', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Gửi duyệt', exact: true })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Sửa bản nháp' })).toBeEnabled()

  await switchAccount(page, 'admin')
  await releaseControl(page)
  await page.getByRole('button', { name: 'Mở khóa phát hành' }).click()
  const unlock = page.getByRole('dialog', { name: 'Mở khóa phát hành' })
  await unlock.getByLabel('Lý do').fill('Đã rà soát xong')
  await unlock.getByRole('button', { name: 'Xác nhận' }).click()
  await expect(page.getByRole('button', { name: 'Khóa phát hành', exact: true })).toBeVisible()
  await switchAccount(page, 'dev1')
  await nav(page, 'Yêu cầu phát hành').click()
  await page.getByRole('link', { name: 'Bản phát hành staging' }).click()
  await expect(page.getByRole('button', { name: 'Gửi lại', exact: true })).toBeEnabled()
  await page.getByRole('button', { name: 'Gửi lại', exact: true }).click()
  await expect(page.getByText('Revision 2')).toBeVisible()
})

test('phase6 refreshes stale comparison and displays a first release without a baseline', async ({ page }) => {
  await page.goto('/')
  await login(page, 'dev1')
  await page.evaluate(() => {
    const original = window.fetch.bind(window)
    let refreshed = false
    document.addEventListener('click', (event) => {
      const button = event.target instanceof Element ? event.target.closest('button') : null
      if (button?.textContent?.trim() === 'Tải lại so sánh') refreshed = true
    }, true)
    window.fetch = async (input, init) => {
      if (typeof input !== 'string' || !input.endsWith('/comparison')) return original(input, init)
      if (!refreshed) {
        return Response.json({ error: { code: 'COMPARISON_STALE', message: 'Mock', details: {}, field_errors: [] } }, { status: 409 })
      }
      const response = await original(input, init)
      return Response.json({ ...await response.json(), baseline: null, base_deployment_id: null,
        permissions_added: [], permissions_removed: [] })
    }
  })
  await nav(page, 'Yêu cầu phát hành').click()
  await page.getByRole('link', { name: 'Bản phát hành staging' }).click()
  await page.getByRole('link', { name: 'So sánh APK' }).click()
  await expect(page.getByText('Bản so sánh đã cũ. Tải lại để xem phiên bản hiện tại.')).toBeVisible()
  await page.getByRole('button', { name: 'Tải lại so sánh' }).click()
  await expect(page.getByText('Chưa có bản nền.')).toBeVisible()
})

test('verification separates the valid signature from deployment eligibility', async ({ page }) => {
  await page.goto('/')
  await login(page, 'dev1')
  await nav(page, 'Yêu cầu phát hành').click()
  await page.getByRole('link', { name: 'Triển khai bản 1.0.0 trên staging' }).click()
  await page.getByRole('link', { name: 'Bằng chứng' }).click()
  const evidence = page.getByRole('region', { name: 'Kết quả kiểm chứng' })
  await expect(evidence.getByText('Chữ ký hợp lệ', { exact: true })).toBeVisible()
  await expect(evidence.getByText('Chưa đủ điều kiện triển khai', { exact: true })).toBeVisible()
  await expect(evidence.getByRole('heading', { name: 'Public key thẻ' }).first()).toBeVisible()
  await expect(evidence.getByRole('heading', { name: 'Chữ ký phê duyệt' }).first()).toBeVisible()
  await evidence.getByText('Chi tiết kỹ thuật', { exact: true }).click()
  await expect(evidence.getByText(/"can_deploy": false/)).toBeVisible()
})
