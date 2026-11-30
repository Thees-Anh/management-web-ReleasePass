import { EmptyState, EpochTime, QueryView } from '@/components/ReadUI'
import type { ApprovalGroup } from '@/types/extended'
import type { ReleaseRequest } from '@/types/phase-one'
import { useProjectMembers } from '@/features/read/useProjectMembers'

export function GroupProgress({ request, query }: { request: ReleaseRequest; query: { data?: ApprovalGroup; error: Error | null } }) {
  const name = useProjectMembers(request.project_id)
  return <section className="panel space-y-3">
    <h2 className="section-title">Tiến độ duyệt</h2>
    {!request.approval_group_id ? <EmptyState>Nhóm duyệt được tạo khi gửi yêu cầu.</EmptyState> :
      <QueryView query={query}>{(group) => <>
        <p className="font-semibold">{group.signed_count}/{group.required_count} người đã ký</p>
        <p>{group.effective ? 'Nhóm duyệt còn hiệu lực' : 'Nhóm duyệt chưa có hiệu lực triển khai'}</p>
        <ul className="divide-y divide-border">
          {group.members.map((item) => <li className="flex flex-wrap justify-between gap-2 py-2" key={item.approver_id}>
            <span>{name(item.approver_id)}</span>
            <span>{item.approval_id ? <>Đã ký · Hết hạn <EpochTime seconds={item.expires_at} /></> : 'Đang chờ'}</span>
          </li>)}
        </ul>
      </>}</QueryView>}
  </section>
}
