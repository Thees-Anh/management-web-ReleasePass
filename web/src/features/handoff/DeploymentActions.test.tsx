import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { SessionContext } from '@/auth/session-context'
import { accounts, devices, installedJob, projects, requests } from '@/mocks/seed'
import { DeploymentActions } from './DeploymentActions'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it('shows a peer approver the prepared job but hides the app handoff', async () => {
  const peer = accounts.find(({ username }) => username === 'appr1')!
  const job = { ...installedJob, status: 'PREPARED' as const }
  vi.stubGlobal('fetch', vi.fn(async (path: string) => Response.json(path.endsWith(job.id)
    ? job : { requests, approvals: [], deployments: [], revocations: [] })))
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  render(<MemoryRouter><QueryClientProvider client={client}>
    <SessionContext.Provider value={{
      signedIn: true, sessionError: null, maintenance: null, maintenanceUntil: 0,
      login: vi.fn(), logout: vi.fn(),
    }}>
      <DeploymentActions user={peer} projectId={projects[0].id} device={devices[0]} jobs={[job]} />
    </SessionContext.Provider>
  </QueryClientProvider></MemoryRouter>)
  fireEvent.change(screen.getByLabelText('Xem lượt triển khai'), { target: { value: job.id } })
  expect(await screen.findByRole('region', { name: 'Chi tiết triển khai' })).toBeVisible()
  expect(screen.queryByRole('region', { name: 'Chạy triển khai trên app' })).not.toBeInTheDocument()
})
