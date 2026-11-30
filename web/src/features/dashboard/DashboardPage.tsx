import { useQuery } from '@tanstack/react-query'
import { Activity, FileText, ShieldAlert } from 'lucide-react'
import { Link, useOutletContext } from 'react-router-dom'
import { cardsApi, projectsApi } from '@/api/endpoints/extended/phase-one'
import { ErrorBanner } from '@/components/ErrorBanner'
import { formatEpochSeconds } from '@/lib/format'
import { jobLabels, requestLabels, type RequestStatus } from '@/types/phase-one'
import type { Workspace } from '@/components/WorkspaceLayout'

async function loadJobs(projectId: string, signal: AbortSignal) {
  const environments = await projectsApi.environments(projectId, signal)
  const devices = (await Promise.all(environments.map((item) => projectsApi.devices(item.id, signal)))).flat()
  return Promise.all(devices.map(async (device) => {
    const deployments = await projectsApi.deployments(device.id, signal)
    const job = deployments.jobs.find((item) => ['STARTED', 'UNKNOWN', 'PREPARED'].includes(item.status))
      ?? deployments.jobs.find((item) => item.id === deployments.current_deployment_id)
    return { device, job }
  }))
}

export function DashboardPage() {
  const { user, project } = useOutletContext<Workspace>()
  const id = project?.id ?? ''
  const requests = useQuery({
    queryKey: ['release-requests', id],
    queryFn: ({ signal }) => projectsApi.requests(id, signal),
    enabled: !!id,
  })
  const jobs = useQuery({
    queryKey: ['dashboard-jobs', id],
    queryFn: ({ signal }) => loadJobs(id, signal),
    enabled: !!id,
  })
  const keys = useQuery({
    queryKey: ['card-notices', 'key'],
    queryFn: ({ signal }) => cardsApi.notices('key', signal),
  })
  const pins = useQuery({
    queryKey: ['card-notices', 'pin'],
    queryFn: ({ signal }) => cardsApi.notices('pin', signal),
  })
  const notices = (['key', 'pin'] as const).flatMap((kind) =>
    ((kind === 'key' ? keys.data : pins.data) ?? [])
      .filter((card) => card.owner_id === user.id)
      .map((card) => ({
        id: card.id, kind, status: kind === 'key' ? card.key_status : card.pin_status,
        expires: kind === 'key' ? card.key_expires_at : card.pin_expires_at,
      })))
  const counts = requests.data?.reduce<Partial<Record<RequestStatus, number>>>((result, item) => {
    result[item.status] = (result[item.status] ?? 0) + 1
    return result
  }, {})

  return (
    <div className="space-y-7">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Tổng quan</h1>
        {project && <p className="mt-1 text-muted-foreground">{project.name}</p>}
      </div>

      {project ? <>
        <section className="panel" aria-labelledby="requests-heading">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="requests-heading" className="section-title"><FileText aria-hidden="true" size={20} /> Yêu cầu phát hành</h2>
            <Link to={`/projects/${id}/requests`} className="text-sm font-medium text-primary underline underline-offset-4">Xem yêu cầu</Link>
          </div>
          {requests.isPending && <p role="status" className="mt-4">Đang tải yêu cầu…</p>}
          {requests.isError && <div className="mt-4"><ErrorBanner error={requests.error} /></div>}
          {counts && <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
            {Object.entries(requestLabels).map(([status, label]) => <div key={status} className="rounded-lg border border-border bg-background p-4">
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd className="mt-2 text-3xl font-semibold tabular-nums">{counts[status as RequestStatus] ?? 0}</dd>
            </div>)}
          </dl>}
        </section>
        <section className="panel" aria-labelledby="jobs-heading">
          <h2 id="jobs-heading" className="section-title"><Activity aria-hidden="true" size={20} /> Triển khai hiện hành</h2>
          {jobs.isPending && <p role="status" className="mt-4">Đang tải thiết bị…</p>}
          {jobs.isError && <div className="mt-4"><ErrorBanner error={jobs.error} /></div>}
          {jobs.data?.length === 0 && <p className="mt-4 text-muted-foreground">Dự án chưa có thiết bị.</p>}
          {jobs.data && jobs.data.length > 0 && <ul className="mt-4 divide-y divide-border">
            {jobs.data.map(({ device, job }) => <li key={device.id} className="flex flex-wrap justify-between gap-2 py-3">
              <span><strong className="font-medium">{device.name}</strong> <span className="ml-2 font-mono text-sm text-muted-foreground">{device.serial}</span></span>
              <span className={job?.status === 'UNKNOWN' ? 'font-semibold text-destructive' : 'text-sm text-muted-foreground'}>
                {job ? jobLabels[job.status] : 'Chưa có lượt triển khai'}
              </span>
            </li>)}
          </ul>}
        </section>
      </> : <p className="panel text-muted-foreground">Bạn chưa có dự án được phép truy cập.</p>}

      <section className="panel" aria-labelledby="cards-heading">
        <h2 id="cards-heading" className="section-title"><ShieldAlert aria-hidden="true" size={20} /> Cảnh báo thẻ của tôi</h2>
        {(keys.isPending || pins.isPending) && <p role="status" className="mt-4">Đang tải cảnh báo…</p>}
        {keys.isError && <div className="mt-4"><ErrorBanner error={keys.error} /></div>}
        {pins.isError && <div className="mt-4"><ErrorBanner error={pins.error} /></div>}
        {keys.isSuccess && pins.isSuccess && notices.length === 0 && <p className="mt-4 text-muted-foreground">Hiện không có cảnh báo thẻ.</p>}
        {notices.length > 0 && <ul className="mt-4 divide-y divide-border">
          {notices.map((notice) => <li key={`${notice.kind}-${notice.id}`} className="flex flex-wrap justify-between gap-2 py-3">
            <span>{notice.kind === 'key' ? 'Khóa ký' : 'PIN'} {notice.status === 'EXPIRED' ? 'đã hết hạn' : 'sắp hết hạn'}</span>
            <span className="text-sm text-muted-foreground">{formatEpochSeconds(notice.expires)}</span>
          </li>)}
        </ul>}
      </section>
    </div>
  )
}
