import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { openAssignedRequest, openSigningFrame, signRequest } from './signing-flow'

async function login(page: Page, username: string) {
  await page.getByLabel('Tên đăng nhập').fill(username)
  await page.getByLabel('Mật khẩu').fill('releasepass-demo')
  await page.getByRole('button', { name: 'Đăng nhập' }).click()
  await expect(page.getByRole('heading', { name: 'Tổng quan' })).toBeVisible()
}

async function switchAccount(page: Page, username: string) {
  await page.locator('summary').filter({ hasText: 'Tài khoản' }).click()
  await page.getByRole('button', { name: 'Đăng xuất' }).click()
  await expect(page).toHaveURL(/\/login$/)
  await login(page, username)
}

function nav(page: Page, name: string) {
  return page.getByRole('navigation', { name: 'Điều hướng chính' }).getByRole('link', { name, exact: true })
}

test('developer creates, assigned approver signs, and preparer prepares and polls to success', async ({ page }) => {
  test.setTimeout(60_000)
  const reason = 'Phát hành thử qua app'
  await page.goto('/')
  await login(page, 'dev1')
  await nav(page, 'Yêu cầu phát hành').click()
  await page.getByRole('button', { name: 'Tạo yêu cầu' }).click()
  const draft = page.getByRole('form', { name: 'Tạo yêu cầu phát hành' })
  await draft.getByLabel('Bản APK').selectOption({ label: 'com.releasepass.demo · 1.1.0' })
  await draft.getByRole('button', { name: 'Tiếp tục' }).click()
  await draft.getByLabel('Môi trường').selectOption({ label: 'staging' })
  await draft.getByLabel('Thiết bị').selectOption({ label: 'Android staging · emulator-5554' })
  await draft.getByLabel('Người duyệt').selectOption({ label: 'appr1' })
  await draft.getByRole('button', { name: 'Tiếp tục' }).click()
  await draft.getByLabel('Lý do').fill(reason)
  await draft.getByRole('button', { name: 'Lưu bản nháp' }).click()
  await page.getByRole('button', { name: 'Gửi duyệt' }).click()
  await expect(page.getByText('Chờ duyệt', { exact: true })).toBeVisible()

  await switchAccount(page, 'appr2')
  await nav(page, 'Chờ duyệt').click()
  await expect(page.getByText('Chưa có yêu cầu chờ bạn duyệt.')).toBeVisible()
  await nav(page, 'Lịch sử').click()
  await page.getByRole('link', { name: reason }).click()
  await expect(page.getByRole('heading', { name: 'Chi tiết yêu cầu' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Xem và ký duyệt' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Từ chối', exact: true })).toHaveCount(0)

  await switchAccount(page, 'appr1')
  await nav(page, 'Chờ duyệt').click()
  await openAssignedRequest(page, reason)
  await signRequest(page)
  await expect(page.getByRole('region', { name: 'Kết quả ký' }).getByText('Đã cấp')).toBeVisible()
  await expect(page.getByText('Đã duyệt', { exact: true })).toBeVisible()
  await page.getByRole('link', { name: 'Chuẩn bị triển khai' }).click()
  await expect(page.getByLabel('Lượt duyệt còn hiệu lực').locator('option:checked')).toHaveText(reason)

  await switchAccount(page, 'appr2')
  await nav(page, 'Triển khai').click()
  const prepare = page.getByRole('form', { name: 'Chuẩn bị triển khai' })
  await prepare.getByLabel('Lượt duyệt còn hiệu lực').selectOption({ label: reason })
  await prepare.getByLabel('Runner').selectOption({ index: 1 })
  await prepare.getByRole('button', { name: 'Chuẩn bị' }).click()
  const run = page.getByRole('region', { name: 'Chạy triển khai trên app' })
  await expect(run.getByText('appr2', { exact: true })).toBeVisible()
  const jobId = await run.locator('code').textContent()
  await expect(run.getByRole('button', { name: 'Sao chép mã triển khai' })).toBeVisible()

  await switchAccount(page, 'admin')
  await nav(page, 'Giám sát triển khai').click()
  await page.getByLabel('Xem lượt triển khai').selectOption(jobId!)
  await expect(page.getByRole('region', { name: 'Chi tiết triển khai' }).getByText('Đã chuẩn bị')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Chạy triển khai trên app' })).toHaveCount(0)

  await switchAccount(page, 'appr2')
  await nav(page, 'Triển khai').click()
  await page.getByLabel('Xem lượt triển khai').selectOption(jobId!)
  await run.getByRole('button', { name: 'Mô phỏng app triển khai' }).click()
  const detail = page.getByRole('region', { name: 'Chi tiết triển khai' })
  await expect(detail.getByText('Đang triển khai', { exact: true })).toBeVisible({ timeout: 12000 })
  await expect(detail.getByText('Thành công')).toBeVisible({ timeout: 15000 })
  await expect(prepare.getByText('Thiết bị chưa có lượt duyệt còn hiệu lực.')).toBeVisible()
  await nav(page, 'Lịch sử').click()
  const fixtureUrl = new URL('../../backend/tests/fixtures/apk/fixtures.json', import.meta.url)
  const fixtures = JSON.parse(await readFile(fixtureUrl, 'utf8')) as { version_name: string; sha256: string }[]
  const sha = fixtures.find(({ version_name }) => version_name === '1.1.0')!.sha256
  const row = page.getByRole('region', { name: 'Lịch sử triển khai' }).getByRole('row').filter({ hasText: jobId! })
  await expect(row.getByTitle(sha)).toBeVisible()
})

test('requires a rejection reason and excludes consumed approvals from prepare', async ({ page }) => {
  await page.goto('/')
  await login(page, 'appr1')
  await nav(page, 'Chờ duyệt').click()
  await openAssignedRequest(page, 'Bản phát hành staging')
  await page.getByRole('button', { name: 'Từ chối', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Từ chối yêu cầu' })
  await dialog.getByRole('button', { name: 'Xác nhận từ chối' }).click()
  await expect(dialog.getByText('Nhập lý do.')).toBeVisible()
  await dialog.getByLabel('Lý do').fill('Cần kiểm tra thêm trên staging')
  await dialog.getByRole('button', { name: 'Xác nhận từ chối' }).click()
  await expect(page.getByText('Từ chối', { exact: true })).toBeVisible()

  const loginResponse = page.waitForResponse((response) => response.url().endsWith('/api/auth/login') && response.ok())
  await switchAccount(page, 'appr2')
  const { token } = await (await loginResponse).json() as { token: string }
  await nav(page, 'Triển khai').click()
  const prepare = page.getByRole('form', { name: 'Chuẩn bị triển khai' })
  await expect(prepare.getByLabel('Lượt duyệt còn hiệu lực').locator('option')).toHaveCount(1)
  const error = await page.evaluate(async (accessToken) => {
    const result = await fetch('/api/deployments/prepare', {
      method: 'POST', headers: {
        Authorization: 'Bearer ' + accessToken, 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID(),
      },
      body: JSON.stringify({ approval_id: '00000000-0000-4000-8000-000000000802', runner_id: '00000000-0000-4000-8000-000000000401' }),
    })
    return { status: result.status, code: (await result.json()).error.code }
  }, token)
  expect(error).toEqual({ status: 409, code: 'APPROVAL_CONSUMED' })
})

test('admin revokes approval with a reason and can lock a started deployment for reconciliation', async ({ page }) => {
  test.setTimeout(75_000)
  await page.goto('/')
  await login(page, 'appr1')
  await nav(page, 'Chờ duyệt').click()
  await openAssignedRequest(page, 'Bản phát hành staging')
  await signRequest(page)
  await expect(page.getByText('Đã duyệt', { exact: true })).toBeVisible({ timeout: 15000 })

  await switchAccount(page, 'admin')
  await nav(page, 'Lịch sử').click()
  await page.getByRole('link', { name: 'Bản phát hành staging' }).click()
  await page.getByRole('button', { name: 'Hủy duyệt khẩn cấp' }).click()
  const revoke = page.getByRole('dialog', { name: 'Hủy duyệt khẩn cấp' })
  await revoke.getByRole('button', { name: 'Xác nhận hủy duyệt' }).click()
  await expect(revoke.getByText('Nhập lý do.')).toBeVisible()
  await revoke.getByLabel('Lý do').fill('Cần xác minh lại bản APK')
  await revoke.getByRole('button', { name: 'Xác nhận hủy duyệt' }).click()
  await expect(page.getByRole('region', { name: 'Lượt duyệt' }).getByText('Đã thu hồi')).toBeVisible()

  await switchAccount(page, 'dev1')
  await nav(page, 'Yêu cầu phát hành').click()
  await page.getByRole('link', { name: 'Bản phát hành staging' }).click()
  await page.getByRole('button', { name: 'Gửi lại', exact: true }).click()
  await expect(page.getByText('Revision 2')).toBeVisible()

  await switchAccount(page, 'appr1')
  await nav(page, 'Chờ duyệt').click()
  await openAssignedRequest(page, 'Bản phát hành staging')
  await signRequest(page)
  await expect(page.getByText('Đã duyệt', { exact: true })).toBeVisible({ timeout: 15000 })

  await switchAccount(page, 'appr2')
  await nav(page, 'Triển khai').click()
  const prepare = page.getByRole('form', { name: 'Chuẩn bị triển khai' })
  await prepare.getByLabel('Lượt duyệt còn hiệu lực').selectOption({ label: 'Bản phát hành staging' })
  await prepare.getByLabel('Runner').selectOption({ index: 1 })
  await prepare.getByRole('button', { name: 'Chuẩn bị' }).click()
  const run = page.getByRole('region', { name: 'Chạy triển khai trên app' })
  const jobId = await run.locator('code').textContent()
  await run.getByRole('button', { name: 'Mô phỏng app triển khai' }).click()
  await expect(run.getByText('Đã gửi mô phỏng. Đang chờ API cập nhật.')).toBeVisible()

  await switchAccount(page, 'admin')
  await nav(page, 'Giám sát triển khai').click()
  await page.getByLabel('Xem lượt triển khai').selectOption(jobId!)
  await page.getByRole('button', { name: 'Đánh dấu chưa rõ kết quả' }).click()
  const mark = page.getByRole('dialog', { name: 'Đánh dấu chưa rõ kết quả' })
  await mark.getByLabel('Lý do').fill('Cần đối soát kết quả thiết bị')
  await mark.getByRole('button', { name: 'Xác nhận đánh dấu' }).click()
  await expect(page.getByRole('alert').filter({ hasText: 'Thiết bị đang khóa' })).toContainText(jobId!)

  await switchAccount(page, 'appr2')
  await nav(page, 'Triển khai').click()
  await expect(page.getByRole('alert').filter({ hasText: 'Thiết bị đang khóa' })).toBeVisible()
  await expect(page.getByRole('form', { name: 'Chuẩn bị triển khai' })).toHaveCount(0)
})

test('expiry closes the bridge and clears the APK review', async ({ page }) => {
  await page.goto('/')
  await login(page, 'appr1')
  await nav(page, 'Chờ duyệt').click()
  await openAssignedRequest(page, 'Bản phát hành staging')
  const challenge = page.waitForResponse((response) => response.url().endsWith('/signing-challenges') && response.ok())
  const frame = await openSigningFrame(page)
  await expect(frame.getByRole('button', { name: 'Kết nối thẻ', exact: true })).toBeVisible()
  const { expires_at } = await (await challenge).json() as { expires_at: number }
  await page.clock.setFixedTime(new Date(expires_at * 1000 + 1))
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect(page.getByText('Phiên ký đã hết hạn. Hãy xem lại APK.')).toBeVisible()
  await expect(page.getByRole('checkbox', { name: 'Tôi đã kiểm tra APK' })).not.toBeChecked()
  await expect(page.getByRole('button', { name: 'Lấy bản cần ký' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Xác nhận nội dung và mở thẻ' })).toBeDisabled()
  await expect(page.locator('iframe[title="Dịch vụ thẻ ReleasePass"]')).toHaveCount(0)
})

test('wrong card closes signing and only the signer can revoke through the bridge', async ({ page }) => {
  await page.goto('/')
  await login(page, 'appr1')
  await nav(page, 'Chờ duyệt').click()
  await openAssignedRequest(page, 'Bản phát hành staging')
  const frame = await openSigningFrame(page)
  await frame.getByRole('button', { name: 'Mô phỏng sai chủ thẻ' }).click()
  await expect(page.getByRole('alert')).toContainText('Thẻ sai chủ · appr2')
  await expect(page.locator('iframe[title="Dịch vụ thẻ ReleasePass"]')).toHaveCount(0)
  await page.getByRole('link', { name: 'Về chi tiết yêu cầu' }).click()
  await signRequest(page)
  await page.getByRole('link', { name: 'Về chi tiết yêu cầu' }).click()
  await page.getByRole('button', { name: 'Hủy lượt duyệt', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Hủy lượt duyệt' })
  await expect(dialog).toContainText('không gỡ APK đã cài')
  await dialog.getByLabel('Lý do').fill('Cần kiểm tra lại APK')
  await dialog.getByRole('button', { name: 'Lấy phiên ký hủy' }).click()
  const revoke = page.frameLocator('iframe[src*="/frame/revoke-approval?"]')
  await revoke.getByRole('button', { name: 'Kết nối thẻ', exact: true }).click()
  await revoke.getByRole('button', { name: 'Mô phỏng xác thực PIN và ký hủy' }).click()
  await expect(page.getByRole('region', { name: 'Ký hủy lượt duyệt' })).toContainText('Đã hủy lượt duyệt')
  await expect(page.getByRole('button', { name: 'Hủy lượt duyệt', exact: true })).toHaveCount(0)
})
