import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { extendedApi } from '@/api/endpoints/extended/phase-six'
import { createJsonMutationIntent } from '@/api/idempotency'
import { useSession } from '@/auth/session-context'
import { EmptyState, EpochTime, QueryView, ReadPage } from '@/components/ReadUI'
import { features } from '@/config/features'
import { MutationFeedback } from '@/features/developer/MutationFeedback'
import { useIdempotentMutation } from '@/features/developer/useIdempotentMutation'
import { ReasonDialog } from '@/features/handoff/ReasonDialog'
import type { ApprovalPolicy, ReleaseControl } from '@/types/extended'
import { useQuery } from '@tanstack/react-query'
import { projectsApi } from '@/api/endpoints/extended/phase-one'
import { useApprovalPolicy, useReleaseControl } from './release-queries'
import { Unavailable } from './Unavailable'

export function ControlPage({ projectId, name }: { projectId: string; name?: string }) {
  return features.releaseFreeze ? <ControlContent key={projectId} projectId={projectId} name={name} />
    : <Unavailable title="Chính sách duyệt và khóa dự án" />
}

function ControlContent({ projectId, name }: { projectId: string; name?: string }) {
  const control = useReleaseControl(projectId)
  const policy = useApprovalPolicy(projectId)
  return <ReadPage title="Chính sách duyệt và khóa dự án" subtitle={name}>
    <QueryView query={control}>{(item) => <FreezeForm item={item} />}</QueryView>
    {features.dualApproval && <QueryView query={policy}>{(item) => <PolicyForm key={item.policy_version} item={item} />}</QueryView>}
  </ReadPage>
}

function refreshRelease(client: ReturnType<typeof useQueryClient>, projectId: string) {
  for (const key of [['release-control', projectId], ['approval-policy', projectId], ['release-requests', projectId],
    ['project-history', projectId], ['release-request'], ['approval-group'], ['request-approvals'], ['device-deployments'], ['deployment'], ['admin-audit']]) {
    void client.invalidateQueries({ queryKey: key })
  }
}

function FreezeForm({ item }: { item: ReleaseControl }) {
  const [editing, edit] = useState(false)
  const { maintenance } = useSession()
  const client = useQueryClient()
  const project = item.project_id
  const mutation = useIdempotentMutation<ReleaseControl>((result) => {
    client.setQueryData(['release-control', project], result)
    edit(false)
    refreshRelease(client, project)
  }, () => refreshRelease(client, project))
  const label = item.frozen ? 'Mở khóa phát hành' : 'Khóa phát hành'
  return <section className="panel space-y-3">
    <h2 className="section-title">Kiểm soát phát hành</h2>
    <p className="font-semibold">{item.frozen ? 'Đang khóa' : 'Đang mở'}</p>
    {item.changed_at !== null && <p className="text-sm">{item.changed_by_username ?? item.changed_by} · <EpochTime seconds={item.changed_at} /> · {item.reason}</p>}
    <button type="button" className="read-button" disabled={!!maintenance} onClick={() => edit(true)}>{label}</button>
    {editing && <ReasonDialog title={label} confirmLabel="Xác nhận" pending={mutation.pending} disabled={!!maintenance}
      onClose={() => edit(false)} onSubmit={(reason) => mutation.run(
        createJsonMutationIntent({ expected_version: item.version, reason }),
        (intent) => extendedApi.freeze(project, !item.frozen, intent),
      )}>
      <p className="text-sm text-muted-foreground">{item.frozen ? 'Các lượt duyệt và triển khai đã hủy vẫn giữ nguyên trạng thái.'
        : 'Lượt duyệt chưa dùng và triển khai đã chuẩn bị sẽ mất hiệu lực. Lượt đang chạy vẫn cần báo kết quả.'}</p>
      <MutationFeedback {...mutation} disabled={!!maintenance} />
    </ReasonDialog>}
  </section>
}

function PolicyForm({ item }: { item: ApprovalPolicy }) {
  const client = useQueryClient()
  const { maintenance } = useSession()
  const [values, update] = useState(item.environments)
  const environments = useQuery({ queryKey: ['environments', item.project_id],
    queryFn: ({ signal }) => projectsApi.environments(item.project_id, signal) })
  const mutation = useIdempotentMutation<ApprovalPolicy>((result) => {
    client.setQueryData(['approval-policy', item.project_id], result)
    refreshRelease(client, item.project_id)
  }, () => refreshRelease(client, item.project_id))

  return <form className="panel space-y-4" aria-label="Chính sách duyệt theo môi trường" onSubmit={(event) => {
    event.preventDefault()
    if (maintenance || mutation.pending) return
    mutation.run(createJsonMutationIntent({ expected_version: item.policy_version, environments: values }),
      (intent) => extendedApi.savePolicy(item.project_id, intent))
  }}>
    <h2 className="section-title">Chính sách duyệt theo môi trường</h2>
    {values.length === 0 ? <EmptyState>Dự án chưa có môi trường.</EmptyState> :
      <QueryView query={environments}>{(items) => <div className="grid gap-3 sm:grid-cols-2">
        {values.map((entry) => <label key={entry.environment_id} className="space-y-1 text-sm font-medium">
          <span>{items.find(({ id }) => id === entry.environment_id)?.name ?? entry.environment_id}</span>
          <select className="read-select" value={entry.required_approvals}
            onChange={(event) => update(values.map((value) => value.environment_id === entry.environment_id
              ? { ...value, required_approvals: event.target.value === '2' ? 2 : 1 } : value))}>
            <option value="1">Một người duyệt</option><option value="2">Hai người duyệt</option>
          </select>
        </label>)}
      </div>}</QueryView>}
    <button className="read-button" type="submit" disabled={!values.length || !!maintenance || mutation.pending}>Lưu chính sách duyệt</button>
    <MutationFeedback {...mutation} disabled={!!maintenance} />
  </form>
}
