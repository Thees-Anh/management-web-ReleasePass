import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { adminApi } from '@/api/endpoints/admin'
import { extendedApi } from '@/api/endpoints/phase-six'
import { createJsonMutationIntent } from '@/api/idempotency'
import { useSession } from '@/auth/session-context'
import { EpochTime, QueryView, ReadPage } from '@/components/ReadUI'
import { Button } from '@/components/ui/Button'
import { DataTable } from '@/components/ui/DataTable'
import { EmptyState } from '@/components/ui/EmptyState'
import { InlineFeedback } from '@/components/ui/InlineFeedback'
import { MutationFeedback } from '@/features/developer/MutationFeedback'
import { useIdempotentMutation } from '@/features/developer/useIdempotentMutation'
import { ReasonDialog } from '@/features/handoff/ReasonDialog'
import { grantLabels } from '@/types/extended'
import type { components } from '@/types/generated/api'
import { features } from '@/config/features'
import { Unavailable } from '@/features/extended/Unavailable'
import { Field } from '@/components/ui/Field'
import { KeyedAdminForm } from './AdminForm'

type Item = components['schemas']['GrantListItem']
const digits = new Intl.NumberFormat('vi-VN')
const pageSize = 20

export function QuotaGrantsPage() {
  return features.quotaGrants ? <AdminGrants /> : <Unavailable title="Cấp hạn mức" />
}

function AdminGrants() {
  const [cardId, choose] = useState('')
  const [page, setPage] = useState(0)
  const [cancel, setCancel] = useState<Item>()
  const [cancelled, setCancelled] = useState('')
  const client = useQueryClient()
  const cards = useQuery({ queryKey: ['active-card-owners'],
    queryFn: ({ signal }) => adminApi.activeCards(signal) })
  const grants = useQuery({ queryKey: ['admin-quota-grants', page], queryFn: ({ signal }) =>
    adminApi.grants(new URLSearchParams({ limit: String(pageSize), offset: String(page * pageSize) }), signal) })
  const refresh = () => {
    void client.invalidateQueries({ queryKey: ['admin-quota-grants'] })
    void client.invalidateQueries({ queryKey: ['admin-audit'] })
  }
  return <ReadPage title="Cấp hạn mức">
    <section className="panel space-y-4">
      <p>Số dư chỉ tăng sau khi chủ thẻ ký nhận</p>
      <QueryView query={cards}>{(items) => {
        const active = items.filter((item) => item.status === 'ACTIVE')
        const card = active.find((item) => item.id === cardId)
        const owner = card?.owner_display_name || card?.owner_username
        return active.length ? <>
          <Field label="Chủ thẻ">{(control) => <select {...control} className="read-select max-w-xl" value={card?.id ?? ''} onChange={(event) => choose(event.target.value)}>
              <option value="">Chọn chủ thẻ</option>
              {active.map((item) => <option key={item.id} value={item.id}>
                {item.owner_display_name || item.owner_username} · Card ID {item.id}
              </option>)}
            </select>}</Field>
          {card && <KeyedAdminForm key={card.id} title="Tạo khoản cấp" submitLabel="Tạo khoản cấp"
            successMessage={`Đã tạo khoản chờ nhận cho ${owner}. Chủ thẻ có thể ký nhận trong Hạn mức ký.`}
            fields={[
              { name: 'amount', label: 'Số lượt ký', pattern: '[1-9][0-9]{0,19}', help: 'Nhập số nguyên dương.' },
              { name: 'reason', label: 'Lý do', maxLength: 4096, pattern: '.*\\S.*' },
              { name: 'claim_expires_at', label: 'Hạn nhận · giờ Việt Nam', type: 'datetime-local' },
            ]} serialize={(data): components['schemas']['GrantInput'] => ({
              amount: String(data.get('amount')), reason: String(data.get('reason')).trim(),
              claim_expires_at: Date.parse(String(data.get('claim_expires_at')) + '+07:00') / 1000,
            })} action={(intent) => extendedApi.createGrant(card.id, intent)}
            onSaved={() => { setPage(0); refresh() }} />}
        </> : <EmptyState>Chưa có thẻ đang hoạt động.</EmptyState>
      }}</QueryView>
    </section>
    <section className="space-y-3">
      <h2 className="section-title">Khoản cấp hạn mức</h2>
      {cancelled && <InlineFeedback state="success">{cancelled}</InlineFeedback>}
      <QueryView query={grants}>{(data) => <>
        <DataTable label="Khoản cấp hạn mức" rows={data.items} pagination={false} rowKey={(item) => item.id} columns={[
          { id: 'owner', label: 'Chủ thẻ', render: (item) => <>{item.owner_display_name || item.owner_username}
            <div className="break-all text-xs text-muted-foreground">Card ID {item.card_id}</div></> },
          { id: 'amount', label: 'Số lượt', render: (item) => digits.format(BigInt(item.amount)) },
          { id: 'reason', label: 'Lý do', render: (item) => <span className="break-words">{item.reason}</span> },
          { id: 'expiry', label: 'Hạn nhận', render: (item) => <EpochTime seconds={item.claim_expires_at} /> },
          { id: 'creator', label: 'Người tạo', render: (item) => item.granted_by_username },
          { id: 'status', label: 'Trạng thái', render: (item) => grantLabels[item.status] },
          { id: 'action', label: 'Thao tác', render: (item) => item.status === 'PENDING_ACCEPTANCE'
            && <Button variant="secondary" onClick={() => { setCancel(item); setCancelled('') }}>Hủy khoản cấp</Button> },
        ]} emptyMessage="Chưa có khoản cấp." />
        <nav aria-label="Phân trang khoản cấp" className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" disabled={!page} onClick={() => setPage(page - 1)}>Trang trước</Button>
          <span>Trang {page + 1} · {data.total} khoản cấp</span>
          <Button variant="secondary" disabled={data.offset + data.limit >= data.total} onClick={() => setPage(page + 1)}>Trang sau</Button>
        </nav>
      </>}</QueryView>
    </section>
    {cancel && <CancelGrant key={cancel.id} item={grants.data?.items.find((item) => item.id === cancel.id) ?? cancel}
      onClose={() => setCancel(undefined)} onError={refresh} onSaved={() => {
        setCancelled(`Đã hủy khoản cấp cho ${cancel.owner_display_name || cancel.owner_username}.`)
        setCancel(undefined)
        refresh()
      }} />}
  </ReadPage>
}

function CancelGrant({ item, onClose, onSaved, onError }: {
  item: Item; onClose: () => void; onSaved: () => void; onError: () => void
}) {
  const { maintenance } = useSession()
  const mutation = useIdempotentMutation(onSaved, onError)
  return <ReasonDialog title="Hủy khoản cấp" confirmLabel="Xác nhận hủy" pending={mutation.pending}
    disabled={!!maintenance || mutation.canRetry || item.status !== 'PENDING_ACCEPTANCE'} onClose={onClose}
    onSubmit={(reason) => mutation.run(createJsonMutationIntent({ reason, expected_version: item.version }),
      (intent) => extendedApi.cancelGrant(item.id, intent))}>
    <p>{item.owner_display_name || item.owner_username} · {digits.format(BigInt(item.amount))} lượt ký · {item.reason}</p>
    <MutationFeedback {...mutation} disabled={!!maintenance} />
  </ReasonDialog>
}
