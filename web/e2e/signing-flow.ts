import { expect, type Page } from '@playwright/test'

export async function openAssignedRequest(page: Page, reason: string) {
  const row = page.getByRole('row').filter({ hasText: reason })
  await row.getByRole('link', { name: 'Xem yêu cầu' }).click()
}

export async function openSigningFrame(page: Page) {
  await page.getByRole('link', { name: 'Xem và ký duyệt' }).click()
  const openFrame = page.getByRole('button', { name: 'Xác nhận nội dung và mở thẻ' })
  await expect(openFrame).toBeDisabled()
  await page.getByRole('checkbox', { name: 'Tôi đã kiểm tra APK' }).check()
  await page.getByRole('button', { name: 'Lấy bản cần ký' }).click()
  await openFrame.click()
  return page.frameLocator('iframe[title="Dịch vụ thẻ ReleasePass"]')
}

export async function signRequest(page: Page) {
  const frame = await openSigningFrame(page)
  const sign = frame.getByRole('button', { name: 'Mô phỏng xác thực PIN và ký duyệt' })
  await expect(sign).toBeDisabled()
  await frame.getByRole('button', { name: 'Kết nối thẻ', exact: true }).click()
  await sign.click()
  await expect(page.getByRole('region', { name: 'Kết quả ký' }).getByText('Đã ký', { exact: true })).toBeVisible()
}
