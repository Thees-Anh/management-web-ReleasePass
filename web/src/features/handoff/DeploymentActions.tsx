import { extendedApi } from '@/api/endpoints/phase-six'
import { features } from '@/config/features'
import { refreshOnFreeze, useReleaseControl } from '@/features/extended/release-queries'
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { projectsApi } from '@/api/endpoints/phase-one'
import { VerificationResult } from '@/features/extended/EvidencePages'
import { handoffApi } from '@/api/endpoints/handoff'
import { readApi } from '@/api/endpoints/phase-two'
import { createJsonMutationIntent } from '@/api/idempotency'
import { canMarkUnknown, canPrepare, canRunDeployment, canPrepareDeployment } from '@/auth/permissions'
import { useSession } from '@/auth/session-context'
import { ErrorBanner } from '@/components/ErrorBanner'
import { CopyField, EpochTime, HashText, QueryView, StatusBadge } from '@/components/ReadUI'
import { MutationFeedback } from '@/features/developer/MutationFeedback'
import { useIdempotentMutation } from '@/features/developer/useIdempotentMutation'
import { jobLabels, type Device, type Job, type Me } from '@/types/phase-one'
import { HandoffPanel } from './HandoffPanel'
import { pollAllowed } from './polling'
import { ReasonDialog } from './ReasonDialog'

export function DeploymentActions({ user, projectId, device, jobs, initialApproval }: {
  user: Me; projectId: string; device: Device; jobs: Job[]; initialApproval?: string
}) {
  const [selected, select] = useState('')
  const navigate = useNavigate()
  const unknown = jobs.filter((job) => job.status === 'UNKNOWN')
  const busy = unknown.length > 0 || jobs.some((job) => job.status === 'STARTED')
  return <div className="space-y-4">
    {unknown.map((job) => <div key={job.id} role="alert" className="space-y-2 rounded-lg border border-red-200 bg-red-50 p-4 text-red-950">
      <p className="font-semibold">Thiết bị đang khóa, cần đối soát cùng deploymentId.</p>
      <code className="break-all text-sm">{job.id}</code><CopyField value={job.id} label="mã triển khai cần đối soát" />
    </div>)}
    {canPrepareDeployment(user, projectId) && !busy && <PrepareForm user={user} projectId={projectId} device={device} onPrepared={(id) => navigate(`/deployments/${id}?project=${projectId}`)}
      initialApproval={initialApproval} />}
    {jobs.length > 0 && <label className="block max-w-xl space-y-1.5 text-sm font-medium">
      <span>Xem lượt triển khai</span>
      <select className="read-select" value={selected} onChange={(event) => select(event.target.value)}>
        <option value="">Chọn lượt triển khai</option>
        {selected && !jobs.some((job) => job.id === selected) && <option value={selected}>{selected}</option>}
        {jobs.map((job) => <option key={job.id} value={job.id}>{job.id} · {jobLabels[job.status]}</option>)}
      </select>
    </label>}
    {selected && <DeploymentDetail key={selected} id={selected} user={user} projectId={projectId} deviceId={device.id} />}
  </div>
}

function PrepareForm({ user, projectId, device, onPrepared, initialApproval }: {
  user: Me; projectId: string; device: Device; onPrepared: (id: string) => void; initialApproval?: string
}) {
  const client = useQueryClient()
  const { maintenance } = useSession()
  const [approvalId, setApproval] = useState(initialApproval ?? '')
  const [runnerId, setRunner] = useState('')
  const frozen = useReleaseControl(projectId).data?.frozen === true
  const history = useQuery({ queryKey: ['project-history', projectId], queryFn: ({ signal }) => readApi.history(projectId, signal) })
  const grouped = features.dualApproval ? history.data?.requests.filter((item) =>
    item.device_id === device.id && !!item.approval_group_id && ['APPROVED', 'PARTIALLY_APPROVED'].includes(item.status)) ?? [] : []
  const groups = useQueries({ queries: grouped.map((item) => ({ queryKey: ['approval-group', item.id],
    queryFn: ({ signal }: { signal: AbortSignal }) => extendedApi.group(item.id, signal) })) })
  const mutation = useIdempotentMutation<Job>((result) => {
    client.setQueryData(['deployment', result.id], result)
    onPrepared(result.id)
    setApproval('')
    void client.invalidateQueries({ queryKey: ['deployments', projectId] })
    void client.invalidateQueries({ queryKey: ['device-deployments', device.id] })
    void client.invalidateQueries({ queryKey: ['project-history', projectId] })
  }, (error) => {
    refreshOnFreeze(error, client, projectId)
    void client.invalidateQueries({ queryKey: ['approval-group'] })
    void client.invalidateQueries({ queryKey: ['deployments', projectId] })
    void client.invalidateQueries({ queryKey: ['device-deployments', device.id] })
    void client.invalidateQueries({ queryKey: ['project-history', projectId] })
  })

  return <QueryView query={history}>{(data) => {
    const ready = [
      ...data.approvals.flatMap((approval) => {
        const request = data.requests.find((item) => item.id === approval.request_id)
        return request?.device_id === device.id && !request.approver_ids && request.status === 'APPROVED'
          && request.revision === approval.revision && canPrepare(user, request, approval)
          ? [{ id: approval.id, request, group: false }] : []
      }),
      ...groups.flatMap((query, index) => !query.error && query.data && canPrepare(user, grouped[index], { status: 'ISSUED', effective: query.data.effective })
        ? [{ id: query.data.id, request: grouped[index], group: true }] : []),
    ]
    const selection = ready.find((item) => item.id === approvalId)
    const allowed = !!device.runner_id && runnerId === device.runner_id && !!selection && !frozen
    return <form className="space-y-3 rounded-lg border border-border p-4" aria-label="Chuẩn bị triển khai" onSubmit={(event) => {
      event.preventDefault()
      if (allowed && !maintenance && !mutation.pending) {
        const payload = selection.group ? { approval_group_id: selection.id, runner_id: runnerId }
          : { approval_id: selection.id, runner_id: runnerId }
        mutation.run(createJsonMutationIntent(payload), selection.group ? extendedApi.prepare : handoffApi.prepare)
      }
    }}>
      <h2 className="section-title">Chuẩn bị triển khai</h2>
      {ready.length === 0 && <p className="text-sm text-muted-foreground">Thiết bị chưa có lượt duyệt còn hiệu lực.</p>}
      {grouped.length > 0 && !ready.some((item) => item.group) && <p className="text-sm text-muted-foreground">Nhóm duyệt chưa đủ chữ ký hoặc đã mất hiệu lực.</p>}
      {!device.runner_id && <p className="text-sm text-muted-foreground">Thiết bị chưa được gán runner.</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block space-y-1.5 text-sm font-medium"><span>Lượt duyệt còn hiệu lực</span>
          <select className="read-select" value={selection ? approvalId : ''}
            disabled={mutation.pending} onChange={(event) => setApproval(event.target.value)}>
            <option value="">Chọn lượt duyệt</option>
            {ready.map(({ id, request }) => <option key={id} value={id}>{request.reason || request.id}</option>)}
          </select>
        </label>
        <label className="block space-y-1.5 text-sm font-medium"><span>Runner</span>
          <select className="read-select" value={runnerId} disabled={mutation.pending} onChange={(event) => setRunner(event.target.value)}>
            <option value="">Chọn runner</option>
            {device.runner_id && <option value={device.runner_id}>{device.runner_id}</option>}
          </select>
        </label>
      </div>
      <button className="read-button" type="submit" disabled={!allowed || mutation.pending || !!maintenance}>
        {mutation.pending ? 'Đang chuẩn bị…' : 'Chuẩn bị'}
      </button>
      <MutationFeedback {...mutation} disabled={!!maintenance || frozen} />
    </form>
  }}</QueryView>
}

export function DeploymentDetail({ id, user, projectId, deviceId, standalone = false }: {
  id: string; user: Me; projectId?: string; deviceId?: string; standalone?: boolean
}) {
  const client = useQueryClient()
  const { maintenance } = useSession()
  const [markOpen, setMarkOpen] = useState(false)
  const [handoffOpen, setHandoffOpen] = useState(false)
  const queryKey = ['deployment', id]
  const job = useQuery({
    queryKey,
    queryFn: ({ signal }) => handoffApi.deployment(id, signal),
    refetchInterval: ({ state }) => pollAllowed(state.error) && ['PREPARED', 'STARTED'].includes(state.data?.status ?? '') ? 5000 : false,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: ({ state }) => pollAllowed(state.error),
    refetchOnReconnect: ({ state }) => pollAllowed(state.error),
  })
  const requestQuery = useQuery({ queryKey: ['release-request', job.data?.request_id],
    enabled: !!job.data, queryFn: ({ signal }) => projectsApi.request(job.data!.request_id, signal) })
  const request = requestQuery.data
  const scope = request?.project_id ?? projectId
  const target = job.data?.device_id ?? deviceId
  const frozen = useReleaseControl(scope ?? '').data?.frozen === true
  const artifact = useQuery({ queryKey: ['artifact', request?.artifact_id], enabled: !!request?.artifact_id,
    queryFn: ({ signal }) => readApi.artifact(request!.artifact_id, signal) })
  const devices = useQuery({ queryKey: ['devices', request?.environment_id], enabled: !!request?.environment_id,
    queryFn: ({ signal }) => projectsApi.devices(request!.environment_id, signal) })
  const device = devices.data?.find((entry) => entry.id === target)
  const members = useQuery({ queryKey: ['project-members', scope], enabled: !!scope,
    queryFn: ({ signal }) => readApi.members(scope!, signal) })
  const verification = useQuery({ queryKey: ['verification', request?.id], enabled: !!request?.id,
    queryFn: ({ signal }) => extendedApi.verification(request!.id, signal) })
  const status = job.data?.status
  useEffect(() => {
    if (!status) return
    if (target) void client.invalidateQueries({ queryKey: ['device-deployments', target] })
    if (scope) {
      void client.invalidateQueries({ queryKey: ['deployments', scope] })
      void client.invalidateQueries({ queryKey: ['project-history', scope] })
      void client.invalidateQueries({ queryKey: ['rollback-current-deployments', scope] })
    }
  }, [status, client, target, scope])

  const mark = useMutation({
    mutationFn: (reason: string) => handoffApi.markUnknown(id, reason),
    retry: false,
    onSuccess: (result) => { client.setQueryData(queryKey, result); setMarkOpen(false) },
    onError: () => void client.invalidateQueries({ queryKey }),
  })
  return <QueryView query={job}>{(item) => {
    const deviceName = device?.name ?? item.device_id
    const canRun = !requestQuery.error && request && canRunDeployment(user, request, item)
    return <section aria-label="Chi tiết triển khai" className="space-y-4">
    {standalone && <>
      <section className="panel space-y-2">
        <h2 className="section-title">Bản sẽ cài</h2>
        <p>Thiết bị đích: {deviceName}</p>
        <Link className="read-link" to={`/requests/${item.request_id}`}>Xem yêu cầu</Link>
        <QueryView query={requestQuery}>{() => <QueryView query={artifact}>{(apk) => <>
          <p>{apk.package_name} · {apk.version_name} ({apk.version_code})</p>
          <HashText hash={apk.sha256} label="SHA-256 APK" />
        </>}</QueryView>}</QueryView>
      </section>
      {request && <QueryView query={verification}>{(result) => <VerificationResult title="Kiểm chứng" result={result} user={user} />}</QueryView>}
      <section className="panel space-y-2">
        <h2 className="section-title">Xác nhận</h2>
        <p>Người chuẩn bị: {item.prepared_by === user.id ? user.username
          : members.data?.find((person) => person.id === item.prepared_by)?.username ?? item.prepared_by}</p>
        {request && <p>{request.action === 'ROLLBACK' ? 'Khôi phục phiên bản' : 'Cài bản phát hành'} lên {deviceName}</p>}
        {canRun && device && device.runner_id !== item.runner_id && <p role="status">Thiết bị đã đổi runner liên kết.</p>}
        {canRun && device && device.runner_id === item.runner_id && <>
          <button className="read-button" type="button" disabled={frozen || !!maintenance || !!verification.error || !verification.data?.can_deploy}
            onClick={() => setHandoffOpen(true)}>Triển khai lên {deviceName}</button>
          {handoffOpen && !frozen && !maintenance && verification.data?.can_deploy && !verification.error &&
            <HandoffPanel kind="run" id={item.id} username={user.username} onClose={() => setHandoffOpen(false)}
              simulateLabel={`Xác nhận triển khai lên ${deviceName} (giả lập)`} />}
        </>}
      </section>
    </>}
    {!standalone && canRun && <Link className="read-link" to={`/deployments/${id}?project=${scope ?? ''}`}>Xem xác nhận triển khai</Link>}
    <section className="panel space-y-2">
      <h2 className="section-title">Tiến trình</h2>
      <div className="flex flex-wrap items-center gap-2"><StatusBadge status={item.status} /><code className="break-all text-sm">{item.id}</code></div>
      <p>Chuẩn bị lúc <EpochTime seconds={item.prepared_at} /></p>
      {item.started_at !== null && <p>Bắt đầu lúc <EpochTime seconds={item.started_at} /></p>}
      {item.finished_at !== null && <p>Kết thúc lúc <EpochTime seconds={item.finished_at} /></p>}
      {item.reason && <p>{item.reason}</p>}
      {item.status === 'SUCCEEDED' && <div className="space-y-2">
        <p>Đã cài trên {deviceName} · Version code quan sát: {item.observed_version_code ?? '—'}</p>
        <HashText hash={item.installed_sha256} label="SHA-256 đã cài" />
        <p>Nếu APK có màn hình khởi chạy, bạn có thể mở ứng dụng từ launcher trên thiết bị.</p>
      </div>}
      {item.status === 'UNKNOWN' && <div role="alert" className="space-y-2 rounded-lg bg-warning-soft p-3">
        <p className="font-semibold">Chưa xác định kết quả</p>
        <p>Thiết bị đang khóa để đối soát lượt triển khai {item.id}.</p>
        <button type="button" className="read-button" disabled={job.isFetching} onClick={() => void job.refetch()}>Kiểm tra lại trạng thái</button>
      </div>}
    </section>
    {canMarkUnknown(user, item) && <button className="read-button mt-3" type="button" disabled={!!maintenance}
      onClick={() => { mark.reset(); setMarkOpen(true) }}>Đánh dấu không rõ kết quả</button>}
    {markOpen && <ReasonDialog title="Đánh dấu không rõ kết quả" confirmLabel="Xác nhận đánh dấu"
      pending={mark.isPending} disabled={!!maintenance || !canMarkUnknown(user, item)}
      onClose={() => setMarkOpen(false)} onSubmit={(reason) => mark.mutate(reason)}>
      <p className="text-sm text-muted-foreground">Thiết bị sẽ giữ khóa để đối soát cùng lượt triển khai này.</p>
      {mark.error && <ErrorBanner error={mark.error} />}
    </ReasonDialog>}
  </section>}}</QueryView>
}
