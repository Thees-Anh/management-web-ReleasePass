import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { extendedApi } from '@/api/endpoints/phase-six'
import { CopyField, EmptyState, EpochTime, HashText, QueryView, ReadPage, ReadTable } from '@/components/ReadUI'
import { features } from '@/config/features'
import { HandoffPanel } from '@/features/handoff/HandoffPanel'
import { pollAllowed } from '@/features/handoff/polling'
import { grantLabels, type Grant, type Quota, type Transaction } from '@/types/extended'
import type { Me } from '@/types/phase-one'
import { Unavailable } from './Unavailable'

const digits = new Intl.NumberFormat('vi-VN')
const quantity = (value: string) => digits.format(BigInt(value))
const transactionTypes = { GRANT_RECEIVED: 'Nhận khoản cấp', APPROVAL_SPENT: 'Dùng lượt ký' }

export function MyQuotaPage({ user }: { user: Me }) {
  return features.quota ? <QuotaContent user={user} /> : <Unavailable title="Hạn mức ký" />
}

function QuotaContent({ user }: { user: Me }) {
  const query = useQuery({ queryKey: ['my-quota'], queryFn: ({ signal }) => extendedApi.quota(signal),
    refetchInterval: ({ state }) => pollAllowed(state.error) ? 5000 : false, refetchIntervalInBackground: false })
  return <ReadPage title="Hạn mức ký">
    <QueryView query={query}>{(quota) => <>
      <Balance quota={quota} />
      <Grants key={quota.card_id} card={quota.card_id} user={user} />
      <Transactions />
    </>}</QueryView>
  </ReadPage>
}

function Balance({ quota }: { quota: Quota }) {
  return <section className="panel space-y-3" aria-label="Số dư đã đối soát">
    <h2 className="section-title">Số dư đã đối soát</h2>
    <p className="text-3xl font-semibold"><span>{quantity(quota.balance)}</span> <span className="text-base font-medium">lượt ký</span></p>
    <p>Đối soát lúc <EpochTime seconds={quota.as_of} /> · {quota.pending_transactions} giao dịch chờ</p>
    {quota.sync_status === 'PENDING_RECONCILIATION' && <p role="status" className="text-amber-900">Đã dùng trên thẻ, chờ đối soát.</p>}
  </section>
}

function Pager({ cursor, next, advance, back }: {
  cursor: string | undefined; next: string | null; advance: (cursor: string) => void; back: () => void
}) {
  return <div className="flex gap-2">
    <button type="button" className="read-button" disabled={!cursor} onClick={back}>Trang trước</button>
    <button type="button" className="read-button" disabled={!next} onClick={() => { if (next) advance(next) }}>Trang sau</button>
  </div>
}

function Transactions() {
  const [filter, setFilter] = useState('')
  const [status, setStatus] = useState('')
  const [pages, setPages] = useState<string[]>([])
  const cursor = pages.at(-1)
  const query = useQuery({ queryKey: ['quota-transactions', filter, status, cursor], queryFn: ({ signal }) => {
    const params = new URLSearchParams({ limit: '5' })
    if (filter) params.set('type', filter)
    if (status) params.set('status', status)
    if (cursor) params.set('cursor', cursor)
    return extendedApi.transactions(params, signal)
  }, refetchInterval: ({ state }) => pollAllowed(state.error) ? 5000 : false, refetchIntervalInBackground: false })
  return <section className="panel space-y-3">
    <h2 className="section-title">Lịch sử hạn mức</h2>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="space-y-1 text-sm font-medium"><span>Loại giao dịch</span>
        <select className="read-select" value={filter} onChange={(event) => { setFilter(event.target.value); setPages([]) }}>
          <option value="">Tất cả</option>{Object.entries(transactionTypes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
      <label className="space-y-1 text-sm font-medium"><span>Trạng thái đối soát</span>
        <select className="read-select" value={status} onChange={(event) => { setStatus(event.target.value); setPages([]) }}>
          <option value="">Tất cả</option><option value="RECONCILED">Đã đối soát</option><option value="PENDING_RECONCILIATION">Chờ đối soát</option>
        </select></label>
    </div>
    <QueryView query={query}>{(page) => <>
      {page.items.length === 0 ? <EmptyState>Chưa có giao dịch phù hợp.</EmptyState> :
        <ReadTable label="Giao dịch hạn mức" headings={['Thời điểm', 'Loại', 'Thay đổi', 'Số dư sau', 'Bằng chứng']}>
          {page.items.map((item) => <tr key={item.transaction_id}>
            <td><EpochTime seconds={item.created_at} /></td><td>{transactionTypes[item.type]}</td>
            <td>{quantity(item.delta)}</td><td>{quantity(item.balance_after)}</td><td><Evidence item={item} /></td>
          </tr>)}
        </ReadTable>}
      <Pager cursor={cursor} next={page.next_cursor} advance={(next) => setPages([...pages, next])} back={() => setPages(pages.slice(0, -1))} />
    </>}</QueryView>
  </section>
}

function Evidence({ item }: { item: Transaction }) {
  const fields = [
    ['Giao dịch', item.transaction_id], ['Chủ thẻ', item.owner_id], ['Card ID', item.card_id],
    ['Admin cấp', item.granted_by], ['Project', item.project_id], ['Yêu cầu', item.request_id],
    ['Revision', item.revision], ['Quyết định', item.decision], ['Mã khoản cấp', item.grant_id],
    ['Operation ID', item.operation_id], ['Số dư trước', quantity(item.balance_before)],
    ['Phiên bản khóa', item.key_version], ['Counter ký', item.sign_counter],
    ['Đối soát', item.status === 'RECONCILED' ? 'Đã đối soát' : 'Đã dùng trên thẻ, chờ đối soát'],
  ]
  return <details><summary className="min-h-11 cursor-pointer py-3">Xem bằng chứng</summary>
    <dl className="min-w-56 space-y-1">
      {fields.map(([label, value]) => <div key={label}><dt className="text-muted-foreground">{label}</dt><dd className="break-all">{value ?? '—'}</dd></div>)}
      <div><dt>SHA-256 descriptor</dt><dd><HashText hash={item.descriptor_hash} label="descriptor hash" /></dd></div>
      <div><dt>Chữ ký ECC</dt><dd><code className="break-all">{item.signature_hex}</code><CopyField value={item.signature_hex} label="chữ ký ECC" /></dd></div>
    </dl>
  </details>
}

function Grants({ card, user }: { card: string; user: Me }) {
  const [pages, setPages] = useState<string[]>([])
  const [status, setStatus] = useState('')
  const [selected, select] = useState<Grant>()
  const cursor = pages.at(-1)
  const query = useQuery({
    queryKey: ['quota-grants', card, status, cursor],
    queryFn: ({ signal }) => { const params = new URLSearchParams({ limit: '5' })
      if (cursor) params.set('cursor', cursor)
      if (status) params.set('status', status)
      return extendedApi.grants(card, params, signal)
    }, refetchInterval: ({ state }) => pollAllowed(state.error) ? 5000 : false, refetchIntervalInBackground: false,
  })
  return <section className="panel space-y-4">
    <h2 className="section-title">Khoản cấp hạn mức</h2>
    <label className="block max-w-xs space-y-1 text-sm font-medium"><span>Trạng thái khoản cấp</span>
      <select className="read-select" value={status} onChange={(event) => { setStatus(event.target.value); setPages([]) }}>
        <option value="">Tất cả</option>{Object.entries(grantLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
    <QueryView query={query}>{(page) => <>
      {page.items.length === 0 ? <EmptyState>Chưa có khoản cấp phù hợp.</EmptyState> :
        <ReadTable label="Khoản cấp hạn mức" headings={['Số lượt', 'Lý do', 'Hạn nhận', 'Trạng thái', 'Thao tác']}>
          {page.items.map((item) => <tr key={item.id}><td>{quantity(item.amount)}</td><td>{item.reason}</td>
            <td><EpochTime seconds={item.claim_expires_at} /></td><td>{grantLabels[item.status]}</td>
            <td>{item.status === 'PENDING_ACCEPTANCE' && <button type="button" className="read-button"
              onClick={() => select(item)}>Nhận trên app</button>}</td></tr>)}
        </ReadTable>}
      <Pager cursor={cursor} next={page.next_cursor} advance={(next) => setPages([...pages, next])} back={() => setPages(pages.slice(0, -1))} />
    </>}</QueryView>
    {selected && <HandoffPanel kind="grant" id={selected.id} username={user.username} simulate={!!query.data?.items.some((item) => item.id === selected.id && item.status === 'PENDING_ACCEPTANCE')} onClose={() => select(undefined)} />}
  </section>
}
