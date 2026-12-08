import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import { developerApi } from '@/api/endpoints/developer'
import { readApi } from '@/api/endpoints/phase-two'
import { canCreateRequest, canUploadArtifact, hasProjectRole } from '@/auth/permissions'
import { EpochTime, QueryView, ReadPage } from '@/components/ReadUI'
import type { Workspace } from '@/components/WorkspaceLayout'
import { AdminDashboard } from './AdminDashboard'
import { ApproverDashboard } from './ApproverDashboard'
import { useWorkSummary } from './work-summary'

export function DashboardPage() {
  const workspace = useOutletContext<Workspace>()
  const { user, project } = workspace
  if (user.is_admin) return <AdminDashboard {...workspace} />
  if (!project) return <ReadPage title="Tổng quan"><p className="panel">Chọn dự án để xem công việc.</p></ReadPage>
  const developer = hasProjectRole(user, project.id, 'DEVELOPER')
  const approver = hasProjectRole(user, project.id, 'APPROVER')
  if (developer && approver) return <MultiRoleDashboard key={project.id} user={user} project={project} />
  if (approver) return <ApproverDashboard {...workspace} />
  return <DeveloperDashboard key={project.id} user={user} project={project} />
}

function MultiRoleDashboard({ user, project }: { user: Workspace['user']; project: NonNullable<Workspace['project']> }) {
  const [reviewing, setReviewing] = useState(false)
  return <div className="space-y-4">
    <div className="flex gap-2" role="group" aria-label="Vai trò công việc">
      <button className="read-button" type="button" aria-pressed={!reviewing} onClick={() => setReviewing(false)}>Developer</button>
      <button className="read-button" type="button" aria-pressed={reviewing} onClick={() => setReviewing(true)}>Approver</button>
    </div>
    {reviewing ? <ApproverDashboard user={user} project={project} /> : <DeveloperDashboard user={user} project={project} />}
  </div>
}

function DeveloperDashboard({ user, project }: { user: Workspace['user']; project: NonNullable<Workspace['project']> }) {
  const { id, name } = project
  const summary = useWorkSummary(id)
  const canManage = canCreateRequest(user, id)
  const drafts = useQuery({
    queryKey: ['release-requests', id, 'latest-own-draft'],
    queryFn: ({ signal }) => developerApi.requests(id, 'DRAFT', '', 0, 1, signal, true),
    enabled: canManage,
  })
  const history = useQuery({
    queryKey: ['project-history', id],
    queryFn: ({ signal }) => readApi.history(id, signal),
  })
  const requests = `/projects/${id}/requests?mine=true`
  const deployments = `/deployments?project=${id}`

  return <ReadPage title="Tổng quan" subtitle={name}>
    {canUploadArtifact(user, id) && <div>
      <Link className="read-button" to={`/projects/${id}/artifacts`}>Tải APK lên</Link>
    </div>}
    {canManage && <section aria-label="Yêu cầu phát hành" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <QueryView query={summary}>{({ my_requests_by_status: counts }) => <>
        <Metric label="Yêu cầu của tôi đang chờ duyệt" to={requests + '&status=PENDING_APPROVAL&status=PARTIALLY_APPROVED'}
          value={(counts.PENDING_APPROVAL ?? 0) + (counts.PARTIALLY_APPROVED ?? 0)} />
        <Metric label="Yêu cầu của tôi bị từ chối" to={requests + '&status=REJECTED'} value={counts.REJECTED ?? 0} />
      </>}</QueryView>
      <section className="panel space-y-2">
        <h2 className="section-title">Bản nháp gần nhất</h2>
        <QueryView query={drafts}>{({ items: [draft] }) => draft
          ? <Link className="read-link" to={`/requests/${draft.id}`}>{draft.reason || draft.release_id}</Link>
          : <p>Chưa có bản nháp.</p>}</QueryView>
        <Link className="read-link" to={requests + '&status=DRAFT'}>Xem bản nháp của tôi</Link>
      </section>
      <section className="panel space-y-2">
        <h2 className="section-title">Phiên bản vừa triển khai</h2>
        <QueryView query={history}>{({ deployments: jobs }) => {
          const latest = jobs.filter((job) => job.status === 'SUCCEEDED' && job.finished_at !== null)
            .sort((left, right) => (right.finished_at ?? 0) - (left.finished_at ?? 0))[0]
          return latest ? <p><Link className="read-link" to={`/deployments/${latest.id}?project=${id}`}>
            {latest.observed_version_code ? `Mã phiên bản ${latest.observed_version_code}` : 'Xem lượt triển khai'}
          </Link> · <EpochTime seconds={latest.finished_at} /></p> : <p>Chưa có lượt triển khai thành công.</p>
        }}</QueryView>
        <Link className="read-link" to={deployments + '&status=SUCCEEDED'}>Xem lượt triển khai thành công</Link>
      </section>
    </section>}
    {!canManage && <section aria-label="Triển khai" className="grid gap-4 sm:grid-cols-2">
      <QueryView query={summary}>{({ deployments: counts }) => <>
        <Metric label="Triển khai đang chạy" to={deployments + '&status=STARTED'} value={counts.started} />
        <Metric label="Triển khai chưa rõ kết quả" to={deployments + '&status=UNKNOWN'} value={counts.unknown} />
      </>}</QueryView>
    </section>}
  </ReadPage>
}

function Metric({ label, value, to }: { label: string; value: number; to: string }) {
  return <section className="panel space-y-2">
    <h2 className="section-title"><Link className="read-link" to={to}>{label}</Link></h2>
    <p className="text-3xl font-bold tabular-nums">{value}</p>
  </section>
}
