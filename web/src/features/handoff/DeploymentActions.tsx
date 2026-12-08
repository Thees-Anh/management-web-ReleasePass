import { extendedApi } from '@/api/endpoints/phase-six'
import { features } from '@/config/features'
import { refreshOnFreeze, useReleaseControl } from '@/features/extended/release-queries'
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { handoffApi } from '@/api/endpoints/handoff'
import { readApi } from '@/api/endpoints/phase-two'
import { createJsonMutationIntent } from '@/api/idempotency'
import { canMarkUnknown, canPrepare, canRunDeployment, canPrepareDeployment } from '@/auth/permissions'
import { useSession } from '@/auth/session-context'
import { ErrorBanner } from '@/components/ErrorBanner'
import { CopyField, QueryView, StatusBadge } from '@/components/ReadUI'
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
  const unknown = jobs.filter((job) => job.status === 'UNKNOWN')
  const busy = unknown.length > 0 || jobs.some((job) => job.status === 'STARTED')
  return <div className="space-y-4">
    {unknown.map((job) => <div key={job.id} role="alert" className="space-y-2 rounded-lg border border-red-200 bg-red-50 p-4 text-red-950">
      <p className="font-semibold">Thiết bị đang khóa, cần đối soát cùng deploymentId.</p>
      <code className="break-all text-sm">{job.id}</code><CopyField value={job.id} label="mã triển khai cần đối soát" />
    </div>)}
    {canPrepareDeployment(user, projectId) && !busy && <PrepareForm user={user} projectId={projectId} device={device} onPrepared={select}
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
    void client.invalidateQueries({ queryKey: ['device-deployments', device.id] })
    void client.invalidateQueries({ queryKey: ['project-history', projectId] })
  }, (error) => {
    refreshOnFreeze(error, client, projectId)
    void client.invalidateQueries({ queryKey: ['approval-group'] })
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

export function DeploymentDetail({ id, user, projectId, deviceId }: { id: string; user: Me; projectId: string; deviceId: string }) {
  const client = useQueryClient()
  const { maintenance } = useSession()
  const [markOpen, setMarkOpen] = useState(false)
  const frozen = useReleaseControl(projectId).data?.frozen === true
  const queryKey = ['deployment', id]
  const job = useQuery({
    queryKey,
    queryFn: ({ signal }) => handoffApi.deployment(id, signal),
    refetchInterval: ({ state }) => pollAllowed(state.error) && ['PREPARED', 'STARTED'].includes(state.data?.status ?? '') ? 5000 : false,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: ({ state }) => pollAllowed(state.error),
    refetchOnReconnect: ({ state }) => pollAllowed(state.error),
  })
  const history = useQuery({ queryKey: ['project-history', projectId], queryFn: ({ signal }) => readApi.history(projectId, signal) })
  const request = history.data?.requests.find((item) => item.id === job.data?.request_id)
  const status = job.data?.status
  useEffect(() => {
    if (!status) return
    void client.invalidateQueries({ queryKey: ['device-deployments', deviceId] })
    void client.invalidateQueries({ queryKey: ['project-history', projectId] })
    void client.invalidateQueries({ queryKey: ['rollback-current-deployments', projectId] })
  }, [status, client, deviceId, projectId])

  const mark = useMutation({
    mutationFn: (reason: string) => handoffApi.markUnknown(id, reason),
    retry: false,
    onSuccess: (result) => { client.setQueryData(queryKey, result); setMarkOpen(false) },
    onError: () => void client.invalidateQueries({ queryKey }),
  })
  return <QueryView query={job}>{(item) => <section aria-label="Chi tiết triển khai" className="rounded-lg border border-border p-4">
    <div className="mb-3 flex flex-wrap items-center gap-2"><StatusBadge status={item.status} /><code className="break-all text-sm">{item.id}</code></div>
    {request && canRunDeployment(user, request, item) && <HandoffPanel kind="run" id={item.id} username={user.username} simulate={item.status === 'PREPARED' && !frozen} />}
    {canMarkUnknown(user, item) && <button className="read-button mt-3" type="button" disabled={!!maintenance}
      onClick={() => { mark.reset(); setMarkOpen(true) }}>Đánh dấu chưa rõ kết quả</button>}
    {markOpen && <ReasonDialog title="Đánh dấu chưa rõ kết quả" confirmLabel="Xác nhận đánh dấu"
      pending={mark.isPending} disabled={!!maintenance || !canMarkUnknown(user, item)}
      onClose={() => setMarkOpen(false)} onSubmit={(reason) => mark.mutate(reason)}>
      <p className="text-sm text-muted-foreground">Thiết bị sẽ giữ khóa để đối soát cùng lượt triển khai này.</p>
      {mark.error && <ErrorBanner error={mark.error} />}
    </ReasonDialog>}
  </section>}</QueryView>
}
