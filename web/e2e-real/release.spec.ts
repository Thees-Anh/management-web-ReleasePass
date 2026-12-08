import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import type { components } from '../src/types/generated/api'

type Schema = components['schemas']
const password = 'releasepass-playwright'
const fixtureDir = new URL('../../backend/tests/fixtures/apk/', import.meta.url)
const apk = fileURLToPath(new URL('app-v1.apk', fixtureDir))

function simulate<T>(input: object): T {
  const result = spawnSync('uv', [
    'run', '--directory', '../backend', '--no-sync', 'python', '../web/e2e-real/backend.py', 'simulate',
  ], { input: JSON.stringify(input), encoding: 'utf8', timeout: 45000 })
  if (result.error || result.status !== 0) throw new Error(result.stderr.trim() || 'Simulator subprocess failed.')
  return JSON.parse(result.stdout) as T
}

async function api<T>(request: APIRequestContext, path: string, token?: string, method = 'GET',
  data?: object | Buffer, contentType?: string) {
  const response = await request.fetch('/api' + path, { method, data, headers: {
    'Idempotency-Key': randomUUID(),
    ...(token ? { Authorization: 'Bearer ' + token } : {}),
    ...(contentType ? { 'Content-Type': contentType } : {}),
  } })
  if (!response.ok()) throw new Error(method + ' ' + path + ': HTTP ' + response.status() + ' ' + await response.text())
  return response.json() as Promise<T>
}

async function token(request: APIRequestContext, username: string) {
  return (await api<Schema['LoginResult']>(request, '/auth/login', undefined, 'POST', { username, password })).token
}

async function login(page: Page, username: string) {
  await page.getByLabel('Tên đăng nhập').fill(username)
  await page.getByLabel('Mật khẩu').fill(password)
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

async function setup(request: APIRequestContext) {
  const admin = await token(request, 'admin')
  const developer = await token(request, 'dev1')
  const preparer = await token(request, 'appr2')
  const projects = await api<Schema['ProjectView'][]>(request, '/projects', admin)
  const project = projects.find(({ name }) => name === 'P1-Demo')!
  const fixture = (JSON.parse(await readFile(new URL('fixtures.json', fixtureDir), 'utf8')) as
    (Pick<Schema['ArtifactView'], 'package_name' | 'certificate_sha256' | 'sha256' | 'version_name'> & { file: string })[])
    .find(({ file }) => file === 'app-v1.apk')!
  const policy = await request.get('/api/projects/' + project.id + '/apk-policy', {
    headers: { Authorization: 'Bearer ' + admin },
  })
  if (policy.status() === 404) {
    await api(request, '/projects/' + project.id + '/apk-policy', admin, 'PUT', {
      package_name: fixture.package_name, certificate_sha256: fixture.certificate_sha256,
    })
  } else {
    expect(policy.ok()).toBe(true)
  }
  const [environment] = await api<Schema['EnvironmentView'][]>(request, '/projects/' + project.id + '/environments', admin)
  const [device] = await api<Schema['DeviceView'][]>(request, '/environments/' + environment.id + '/devices', admin)
  const users = await api<Schema['UserView'][]>(request, '/users', admin)
  const approver = users.find(({ username }) => username === 'appr1')!
  const card = (await api<Schema['CardView'][]>(request, '/cards', admin))
    .find(({ owner_id, status }) => owner_id === approver.id && status === 'ACTIVE')
    ?? simulate<Schema['CardView']>({ action: 'enroll', username: 'admin', owner_id: approver.id })
  return { admin, developer, preparer, project, environment, device, fixture, users, approver, card }
}

async function sign(request: APIRequestContext, data: Awaited<ReturnType<typeof setup>>,
  release: Schema['ReleaseView'], prefix = '') {
  const grant = await api<Schema['GrantView']>(request, '/cards/' + data.card.id + '/quota-grants', data.admin, 'POST', {
    amount: '1', reason: 'Playwright signing', claim_expires_at: Math.floor(Date.now() / 1000) + 600,
  })
  return simulate<Schema['ApprovalView']>({ action: 'sign', username: 'appr1', prefix,
    card_id: data.card.id, grant_id: grant.id, request_id: release.id, revision: release.revision })
}

test('uploads, submits, observes a simulator signature and deploys through the real API', async ({ page, request }) => {
  const data = await setup(request)
  const reason = 'Playwright phát hành thật'
  await page.goto('/')
  await login(page, 'dev1')
  await nav(page, 'Kho APK').click()
  await page.getByLabel('Tệp APK').setInputFiles(apk)
  await page.getByRole('button', { name: 'Tải lên' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Đã nhận ' })).toBeVisible()
  await nav(page, 'Yêu cầu phát hành').click()
  await page.getByRole('button', { name: 'Tạo yêu cầu' }).click()
  const draft = page.getByRole('form', { name: 'Tạo yêu cầu phát hành' })
  await draft.getByLabel('Bản APK').selectOption({ label: data.fixture.package_name + ' · ' + data.fixture.version_name })
  await draft.getByRole('button', { name: 'Tiếp tục' }).click()
  await draft.getByLabel('Môi trường').selectOption(data.environment.id)
  await draft.getByLabel('Thiết bị').selectOption(data.device.id)
  await draft.getByLabel('Người duyệt').selectOption(data.approver.id)
  await draft.getByRole('button', { name: 'Tiếp tục' }).click()
  await draft.getByLabel('Lý do').fill(reason)
  await draft.getByRole('button', { name: 'Lưu bản nháp' }).click()
  await page.getByRole('button', { name: 'Gửi duyệt' }).click()
  await expect(page.getByText('Chờ duyệt', { exact: true })).toBeVisible()
  const requestId = new URL(page.url()).pathname.split('/').at(-1)!
  const release = await api<Schema['ReleaseView']>(request, '/release-requests/' + requestId, data.developer)
  await sign(request, data, release)
  await expect(page.getByText('Đã duyệt', { exact: true })).toBeVisible({ timeout: 20000 })

  await switchAccount(page, 'appr2')
  await nav(page, 'Triển khai').click()
  const form = page.getByRole('form', { name: 'Chuẩn bị triển khai' })
  await form.getByLabel('Lượt duyệt còn hiệu lực').selectOption({ label: reason })
  await form.getByLabel('Runner').selectOption(data.device.runner_id!)
  await form.getByRole('button', { name: 'Chuẩn bị', exact: true }).click()
  const handoff = page.getByRole('region', { name: 'Chạy triển khai trên app' })
  await expect(handoff.getByRole('button', { name: 'Sao chép mã triển khai' })).toBeVisible()
  const jobId = (await handoff.locator('code').textContent())!
  const runners = await api<Schema['RunnerView'][]>(request, '/runners', data.admin)
  const bound = runners.find(({ id }) => id === data.device.runner_id)!
  const runner = await api<Schema['RunnerTokenView']>(request, '/runners/' + bound.id + '/rotate-token',
    data.admin, 'POST', { expected_version: bound.version })

  const other = await api<Schema['UserView']>(request, '/users', data.admin, 'POST', {
    username: 'appr-other-' + randomUUID(), password,
  })
  await api(request, '/projects/' + data.project.id + '/members', data.admin, 'POST', {
    user_id: other.id, role: 'APPROVER',
  })
  const wrong = await request.post('/api/runner/jobs/' + jobId + '/commit', { headers: {
    Authorization: 'Bearer ' + await token(request, other.username),
    'X-Runner-Token': runner.token, 'Idempotency-Key': randomUUID(),
  } })
  expect(wrong.status()).toBe(403)
  expect((await wrong.json()).error.code).toBe('PREPARER_MISMATCH')

  simulate({ action: 'run', username: 'appr2', deployment_id: jobId, runner_token: runner.token })
  const detail = page.getByRole('region', { name: 'Chi tiết triển khai' })
  await expect(detail.getByText('Thành công', { exact: true })).toBeVisible({ timeout: 20000 })
  await nav(page, 'Lịch sử').click()
  const row = page.getByRole('region', { name: 'Lịch sử triển khai' }).getByRole('row').filter({ hasText: jobId })
  await expect(row.getByTitle(data.fixture.sha256)).toBeVisible()
})

test('backend rejects self approval, frozen prepare, and partial quorum', async ({ request }) => {
  const data = await setup(request)
  const { admin, developer, preparer, project, environment, device, fixture, users, approver } = data
  const artifact = await api<Schema['ArtifactView']>(request, '/artifacts?project_id=' + project.id,
    developer, 'POST', await readFile(apk), 'application/octet-stream')
  expect(artifact.sha256).toBe(fixture.sha256)
  const projectPath = '/projects/' + project.id
  const draft = { project_id: project.id, environment_id: environment.id, device_id: device.id,
    artifact_id: artifact.id, reason: 'Playwright kiểm tra chặn' }
  const denied = await request.post('/api/release-requests', { headers: {
    Authorization: 'Bearer ' + developer, 'Idempotency-Key': randomUUID(),
  }, data: { ...draft, approver_id: users.find(({ username }) => username === 'dev1')!.id } })
  expect(denied.status()).toBe(403)
  expect((await denied.json()).error.code).toBe('SELF_APPROVAL_FORBIDDEN')

  const single = await api<Schema['ReleaseView']>(request, '/release-requests', developer, 'POST',
    { ...draft, approver_id: approver.id })
  const release = await api<Schema['ReleaseView']>(request, '/release-requests/' + single.id + '/submit',
    developer, 'POST', { revision: single.revision })
  const approval = await sign(request, data, release)
  const control = await api<Schema['ReleaseControlView']>(request, projectPath + '/release-control', admin)
  const frozen = await api<Schema['ReleaseControlView']>(request, projectPath + '/freeze', admin, 'POST',
    { expected_version: control.version, reason: 'Playwright freeze' })
  const prepareHeaders = { Authorization: 'Bearer ' + preparer, 'Idempotency-Key': randomUUID() }
  const frozenReply = await request.post('/api/deployments/prepare', { headers: prepareHeaders,
    data: { approval_id: approval.id, runner_id: device.runner_id } })
  expect(frozenReply.status()).toBe(409)
  expect((await frozenReply.json()).error.code).toBe('PROJECT_FROZEN')
  await api(request, projectPath + '/unfreeze', admin, 'POST',
    { expected_version: frozen.version, reason: 'Playwright unfreeze' })

  const policy = await api<Schema['ApprovalPolicyView']>(request, projectPath + '/approval-policy', admin)
  await api(request, projectPath + '/approval-policy', admin, 'PUT', {
    expected_version: policy.policy_version, environments: [{ environment_id: environment.id, required_approvals: 2 }],
  })
  const dual = await api<Schema['ReleaseView']>(request, '/v2/release-requests', developer, 'POST', { ...draft,
    approver_ids: [approver.id, users.find(({ username }) => username === 'appr2')!.id] })
  const submitted = await api<Schema['ReleaseView']>(request, '/release-requests/' + dual.id + '/submit', developer, 'POST',
    { revision: dual.revision })
  await sign(request, data, submitted, '/v2')
  const group = await api<Schema['ApprovalGroupView']>(request, '/release-requests/' + dual.id + '/approval-group', preparer)
  expect(group).toMatchObject({ signed_count: 1, required_count: 2, effective: false })
  const partial = await request.post('/api/v2/deployments/prepare', { headers: prepareHeaders,
    data: { approval_group_id: group.id, runner_id: device.runner_id } })
  expect(partial.status()).toBe(409)
  expect((await partial.json()).error.code).toBe('QUORUM_NOT_MET')
})
