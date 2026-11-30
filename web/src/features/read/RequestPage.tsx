import { extendedApi } from '@/api/endpoints/phase-six'
import { FrozenBanner } from '@/features/extended/FrozenBanner'
import { GroupProgress } from '@/features/extended/GroupProgress'
import { Link } from 'react-router-dom'
import { features } from '@/config/features'
import { useEffect, useState } from 'react'
import { ApprovalActions } from '@/features/handoff/ApprovalActions'
import { pollAllowed } from '@/features/handoff/polling'
import { RequestActions } from '@/features/developer/RequestActions'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { projectsApi } from '@/api/endpoints/phase-one'
import { readApi } from '@/api/endpoints/phase-two'
import { CopyField, EmptyState, EpochTime, HashText, QueryView, ReadPage, ReadTable, StatusBadge } from '@/components/ReadUI'
import type { Me, ReleaseRequest } from '@/types/phase-one'
import { actionLabels } from './request-labels'
import { useProjectMembers } from './useProjectMembers'

export function RequestPage({ request, user, projectName = request.project_id }: { request: ReleaseRequest; user?: Me; projectName?: string }) {
  const { id, project_id: projectId } = request
  const client = useQueryClient()
  const [handoffPolling, setPolling] = useState(false)
  const polling = !!user && (handoffPolling || ['PENDING_APPROVAL', 'PARTIALLY_APPROVED'].includes(request.status))
  const memberName = useProjectMembers(projectId)
  const artifact = useQuery({
    queryKey: ['artifact', request.artifact_id],
    queryFn: ({ signal }) => readApi.artifact(request.artifact_id, signal),
  })
  const target = useQuery({
    queryKey: ['request-target', projectId, request.environment_id, request.device_id],
    queryFn: async ({ signal }) => {
      const [environments, devices] = await Promise.all([
        projectsApi.environments(projectId, signal),
        projectsApi.devices(request.environment_id, signal),
      ])
      return {
        environment: environments.find((item) => item.id === request.environment_id)?.name,
        device: devices.find((item) => item.id === request.device_id)?.serial,
      }
    },
  })
  const approvals = useQuery({
    queryKey: ['request-approvals', id],
    queryFn: ({ signal }) => readApi.approvals(id, signal),
    refetchInterval: ({ state }) => polling && pollAllowed(state.error) ? 5000 : false,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: ({ state }) => pollAllowed(state.error),
    refetchOnReconnect: ({ state }) => pollAllowed(state.error),
  })
  const history = useQuery({
    queryKey: ['project-history', projectId],
    queryFn: ({ signal }) => readApi.history(projectId, signal),
  })

  const group = useQuery({ queryKey: ['approval-group', id], enabled: features.dualApproval && !!request.approval_group_id,
    queryFn: ({ signal }) => extendedApi.group(id, signal),
    refetchInterval: ({ state }) => polling && pollAllowed(state.error) ? 5000 : false, refetchIntervalInBackground: false })
  const approvalsUpdatedAt = approvals.dataUpdatedAt
  useEffect(() => {
    if (!polling || !approvalsUpdatedAt) return
    void client.invalidateQueries({ queryKey: ['release-request', id] })
    void client.invalidateQueries({ queryKey: ['approval-group', id] })
    void client.invalidateQueries({ queryKey: ['release-requests', projectId] })
    void client.invalidateQueries({ queryKey: ['project-history', projectId] })
  }, [polling, approvalsUpdatedAt, id, projectId, client])

  return <ReadPage title="Chi tiết yêu cầu" subtitle={actionLabels[request.action]}>
    {user && <FrozenBanner projectId={projectId} />}
    {features.dualApproval && request.approver_ids && <GroupProgress request={request} query={group} />}
    {(features.apkCompare || features.verification) && <nav aria-label="Bằng chứng yêu cầu" className="flex flex-wrap gap-2">
      {features.apkCompare && <Link className="read-button" to={`/requests/${id}/compare`}>So sánh APK</Link>}
      {features.verification && <Link className="read-button" to={`/requests/${id}/verification`}>Kiểm chứng</Link>}
    </nav>}
    {user && <ApprovalActions request={request} user={user} approvals={approvals.error ? [] : approvals.data ?? []} onPolling={setPolling} roundInvalid={group.data?.status === 'INVALIDATED'} />}
    {user && <RequestActions request={request} user={user} projectName={projectName} roundInvalid={group.data?.status === 'INVALIDATED'} hasEffectiveApproval={request.approver_ids && features.dualApproval ? group.data?.effective : approvals.isSuccess ? approvals.data.some((item) => item.effective && item.revision === request.revision) : undefined} />}
    <section className="panel space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <StatusBadge status={request.status} />
        <span className="text-sm text-muted-foreground">Revision {request.revision}</span>
      </div>
      <dl className="grid gap-4 sm:grid-cols-2">
        <div><dt className="text-sm text-muted-foreground">Lý do</dt><dd className="mt-1 break-words font-medium">{request.reason || '—'}</dd></div>
        <div><dt className="text-sm text-muted-foreground">Mã yêu cầu</dt><dd className="break-all font-mono text-sm">{id}<CopyField value={id} label="mã yêu cầu" /></dd></div>
        <div><dt className="text-sm text-muted-foreground">Người tạo</dt><dd className="mt-1 break-all">{memberName(request.requester_id)}</dd></div>
        <div><dt className="text-sm text-muted-foreground">Người duyệt</dt><dd className="mt-1 break-all">{request.approver_ids?.map(memberName).join(", ") ?? memberName(request.approver_id)}</dd></div>
      </dl>
    </section>
    <div className="grid gap-4 xl:grid-cols-2">
      <section className="panel space-y-3"><h2 className="section-title">APK</h2>
        <QueryView query={artifact}>{(item) => <>
          <p className="break-all font-medium">{item.package_name}</p>
          <p>{item.version_name} <span className="font-mono text-sm">({item.version_code})</span></p>
          <HashText hash={item.sha256} label="SHA-256 APK" />
        </>}</QueryView>
      </section>
      <section className="panel space-y-3"><h2 className="section-title">Đích triển khai</h2>
        <QueryView query={target}>{({ environment, device }) => <dl className="grid gap-3">
          <div><dt className="text-sm text-muted-foreground">Môi trường</dt><dd className="break-all">{environment ?? request.environment_id}</dd></div>
          <div><dt className="text-sm text-muted-foreground">Thiết bị</dt><dd className="break-all">{device ?? request.device_id}</dd></div>
        </dl>}</QueryView>
      </section>
    </div>
    <section className="panel space-y-4">
      <h2 className="section-title">Lượt duyệt</h2>
      <QueryView query={approvals}>{(items) => items.length === 0 ? <EmptyState>Yêu cầu chưa có lượt duyệt.</EmptyState> : (
        <ReadTable label="Lượt duyệt" headings={['Người duyệt', 'Trạng thái', 'Hiệu lực', 'Thời điểm cấp', 'Hết hạn']}>
          {items.map((item) => <tr key={item.id}>
            <td className="break-all">{memberName(item.approver_id)}</td><td><StatusBadge status={item.status} /></td>
            <td>{item.effective ? 'Còn hiệu lực' : 'Không còn hiệu lực'}</td>
            <td><EpochTime seconds={item.issued_at} /></td><td><EpochTime seconds={item.expires_at} /></td>
          </tr>)}
        </ReadTable>
      )}</QueryView>
    </section>
    <section className="panel space-y-4">
      <h2 className="section-title">Lịch sử yêu cầu</h2>
      <QueryView query={history}>{(items) => {
        const relatedApprovals = items.approvals.filter((item) => item.request_id === id)
        const events = [
          { key: 'created', label: 'Tạo yêu cầu', at: request.created_at },
          ...relatedApprovals.map((item) => ({ key: item.id, label: 'Cấp lượt duyệt', at: item.issued_at })),
          ...items.revocations.filter((item) => relatedApprovals.some((approval) => approval.id === item.approval_id))
            .map((item) => ({ key: item.id, label: 'Thu hồi lượt duyệt', at: item.created_at })),
          ...items.deployments.filter((item) => item.request_id === id)
            .flatMap((item) => [
              { key: item.id + '-prepared', label: 'Chuẩn bị triển khai', at: item.prepared_at },
              ...(item.started_at === null ? [] : [{ key: item.id + '-started', label: 'Bắt đầu triển khai', at: item.started_at }]),
              ...(item.finished_at === null ? [] : [{ key: item.id + '-finished', label: 'Kết thúc triển khai', at: item.finished_at }]),
            ]),
          ...(request.updated_at > request.created_at ? [{ key: 'updated', label: 'Cập nhật yêu cầu', at: request.updated_at }] : []),
        ].sort((left, right) => right.at - left.at)
        return <ol className="divide-y divide-border">{events.map((event) =>
          <li key={event.key} className="flex flex-wrap justify-between gap-2 py-3">
            <span>{event.label}</span><span className="text-sm text-muted-foreground"><EpochTime seconds={event.at} /></span>
          </li>)}</ol>
      }}</QueryView>
    </section>
  </ReadPage>
}
