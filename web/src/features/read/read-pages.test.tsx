import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { type ReactElement } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { setAccessToken } from '@/api/client'
import { authApi } from '@/api/endpoints/phase-one'
import { handlers } from '@/mocks/handlers'
import { accounts, installedJob, mockArtifacts, mockPassword, projects, requests } from '@/mocks/seed'
import { ArtifactsPage } from './ArtifactsPage'
import { DeploymentsPage } from './DeploymentsPage'
import { HistoryPage } from './HistoryPage'
import { MyCardPage } from './MyCardPage'
import { MyReceiptsPage } from './MyReceiptsPage'
import { RequestPage } from './RequestPage'
import { RequestsPage } from './RequestsPage'

const server = setupServer(...handlers)
const [project] = projects
const approver = accounts.find((account) => account.username === 'appr2')!
const traceId = 'read-test-403'

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))
beforeEach(async () => {
  server.use(http.get('/api/me/profile', () => HttpResponse.json({
    display_name: approver.username,
    photo_sha256: null,
  })))
  const intercepted = globalThis.fetch
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) =>
    // React Query uses jsdom's AbortSignal here, while MSW wraps Node's fetch.
    intercepted(typeof input === 'string' ? new URL(input, window.location.origin) : input, { ...init, signal: undefined }))
  const { token } = await authApi.login(approver.username, mockPassword)
  setAccessToken(token)
})
afterEach(() => {
  cleanup()
  setAccessToken(null)
  server.resetHandlers()
  vi.unstubAllGlobals()
})
afterAll(() => server.close())

function show(page: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  render(<QueryClientProvider client={client}>
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>{page}</MemoryRouter>
  </QueryClientProvider>)
}

const cases = [
  {
    title: 'Kho APK', page: <ArtifactsPage projectId={project.id} />,
    sample: mockArtifacts[0].artifact.version_name, path: '/api/projects/:id/artifacts',
    empty: [], emptyText: 'Chưa có APK trên trang này.',
  },
  {
    title: 'Yêu cầu phát hành', page: <RequestsPage projectId={project.id} />,
    sample: requests[0].reason, path: '/api/v2/release-requests',
    empty: { items: [], total: 0 }, emptyText: 'Không có yêu cầu khớp bộ lọc.',
  },
  {
    title: 'Chi tiết yêu cầu', page: <RequestPage request={requests[2]} />,
    sample: 'Đã sử dụng', path: '/api/release-requests/:id/approvals',
    empty: [], emptyText: 'Yêu cầu chưa có lượt duyệt.',
  },
  {
    title: 'Triển khai', page: <DeploymentsPage project={project} />,
    sample: 'Mã triển khai hiện hành', path: '/api/devices/:id/deployments',
    empty: { current_deployment_id: null, jobs: [] }, emptyText: 'Thiết bị chưa có lượt triển khai.',
  },
  {
    title: 'Lịch sử và rollback', page: <HistoryPage projectId={project.id} />,
    sample: 'Đối chiếu lại bản phát hành', path: '/api/projects/:id/history',
    empty: { requests: [], approvals: [], deployments: [], revocations: [] }, emptyText: 'Chưa có yêu cầu trong lịch sử.',
  },
  {
    title: 'Thẻ của tôi', page: <MyCardPage user={approver} />,
    sample: 'Lượt nhập PIN còn lại: Chưa xác định', path: '/api/cards',
    empty: [], emptyText: 'Bạn chưa có thẻ.',
  },
  {
    title: 'Biên nhận đã lưu', page: <MyReceiptsPage />,
    sample: 'Biên nhận #9007199254740993', path: '/api/me/receipt-archives',
    empty: { items: [], offset: 0, limit: 10, total: 0 }, emptyText: 'Trang này chưa có biên nhận.',
  },
]

describe.each(cases)('$title', ({ page, sample, path, empty, emptyText }) => {
  it('renders seeded MSW data', async () => {
    show(page)
    expect((await screen.findAllByText(sample))[0]).toBeVisible()
  })

  it('shows an empty state', async () => {
    server.use(http.get(path, () => HttpResponse.json(empty)))
    show(page)
    expect(await screen.findByText(emptyText)).toBeVisible()
  })

  it('shows the 403 and correlation ID', async () => {
    server.use(http.get(path, () => HttpResponse.json({
      error: { code: 'FORBIDDEN', message: 'Không đủ quyền.', details: {}, field_errors: [] },
    }, { status: 403, headers: { 'X-Correlation-ID': traceId } })))
    show(page)
    expect(await screen.findByText('403 — Không có quyền truy cập')).toBeVisible()
    const alert = within(screen.getByRole('alert'))
    await userEvent.click(alert.getByText('Chi tiết lỗi'))
    expect(alert.getByText(traceId)).toBeVisible()
  })
})

it('combines status and version or package search on the server', async () => {
  show(<RequestsPage projectId={project.id} />)
  await screen.findByText(requests[0].reason)
  fireEvent.change(screen.getByLabelText('Trạng thái'), { target: { value: 'PENDING_APPROVAL' } })
  expect(await screen.findByText(requests[0].reason)).toBeVisible()
  expect(screen.queryByText(requests[1].reason)).not.toBeInTheDocument()
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'unmatched.package' } })
  fireEvent.click(screen.getByRole('button', { name: 'Tìm' }))
  expect(await screen.findByText('Không có yêu cầu khớp bộ lọc.')).toBeVisible()
})

it('paginates receipt archives and renders the untruncated counter and signature', async () => {
  show(<MyReceiptsPage />)
  const title = 'Biên nhận #9007199254740993'
  await screen.findByText(title)
  fireEvent.change(screen.getByLabelText('Số mục mỗi trang'), { target: { value: '1' } })
  await screen.findByText('1–1 / 2')
  fireEvent.click(screen.getByText(title).closest('summary')!)
  expect(screen.getByText('3006020101020101')).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'Trang sau' }))
  expect(await screen.findByText('Biên nhận #9007199254740992')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Trang sau' })).toBeDisabled()
})

it('shows the exact installed hash only for a successful deployment', async () => {
  const failedHash = 'de'.repeat(32)
  server.use(http.get('/api/projects/:id/history', () => HttpResponse.json({
    requests: [requests[2]], approvals: [], revocations: [],
    deployments: [installedJob, { ...installedJob, id: 'failed-job', status: 'FAILED', installed_sha256: failedHash }],
  })))
  show(<HistoryPage projectId={project.id} />)
  expect(await screen.findByTitle(installedJob.installed_sha256!)).toBeVisible()
  expect(screen.getByText('Thất bại')).toBeVisible()
  expect(screen.queryByTitle(failedHash)).not.toBeInTheDocument()
})

it('filters project history by device, release action, and event date', async () => {
  const rollback = { ...requests[1], device_id: 'rollback-device', action: 'ROLLBACK', reason: 'Rollback fixture' }
  server.use(http.get('/api/projects/:id/history', () => HttpResponse.json({
    requests: [requests[0], rollback], approvals: [], deployments: [], revocations: [],
  })))
  show(<HistoryPage projectId={project.id} />)
  expect(await screen.findByRole('link', { name: rollback.reason })).toBeVisible()
  fireEvent.change(screen.getByLabelText('Thiết bị'), { target: { value: rollback.device_id } })
  expect(screen.queryByRole('link', { name: requests[0].reason })).not.toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Hành động'), { target: { value: 'RELEASE' } })
  expect(screen.getByText('Không có sự kiện khớp bộ lọc.')).toBeVisible()
  fireEvent.change(screen.getByLabelText('Hành động'), { target: { value: 'ROLLBACK' } })
  expect(screen.getByRole('link', { name: rollback.reason })).toBeVisible()
  fireEvent.change(screen.getByLabelText('Đến ngày'), { target: { value: '2000-01-01' } })
  expect(screen.getByText('Không có sự kiện khớp bộ lọc.')).toBeVisible()
})
