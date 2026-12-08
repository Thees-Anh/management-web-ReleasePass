import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { adminApi } from '@/api/endpoints/admin'
import { cardsApi, type CardRecord } from '@/api/endpoints/cards'
import { cardLabApi } from '@/api/endpoints/extended/card-lab'
import { canManageCards, canReadAudit } from '@/auth/permissions'
import { useSession } from '@/auth/session-context'
import { ErrorBanner } from '@/components/ErrorBanner'
import { CopyField, EpochTime, HashText, QueryView, ReadPage, ReadTable } from '@/components/ReadUI'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { DataTable } from '@/components/ui/DataTable'
import { Drawer } from '@/components/ui/Drawer'
import { PersonLabel } from '@/components/ui/PersonLabel'
import { StatusBadge } from '@/components/ui/StatusBadge'
import { Tabs } from '@/components/ui/Tabs'
import { isMockMode } from '@/config/features'
import { CardProfile } from '@/features/cards/CardProfile'
import type { Me } from '@/types/phase-one'
import { AdminForm } from './AdminForm'
import { useAdminAction } from './useAdminAction'

export function CardsPage({ user }: { user: Me }) {
  const [search, setSearch] = useSearchParams()
  const cards = useQuery({ queryKey: ['cards', 'registry'], queryFn: ({ signal }) => cardsApi.list(signal) })
  const images = useQuery({ queryKey: ['card-images'], enabled: isMockMode, queryFn: ({ signal }) => cardLabApi.images(signal) })
  const activeTab = search.get('tab') ?? 'info'
  const selected = search.get('card')
  const changeId = search.get('change') ?? undefined
  return <ReadPage title="Quản lý thẻ">
    {canManageCards(user) && <Link className="read-button" to="/admin/cards/new">Cấp thẻ mới</Link>}
    <QueryView query={cards}>{(items) => {
      const card = items.find(({ id }) => id === selected)
      return <>
        <DataTable label="Danh sách thẻ" rows={items} rowKey={(item) => item.id} emptyMessage="Chưa có thẻ đăng ký."
          columns={[
            { id: 'owner', label: 'Chủ thẻ', render: (item) => <PersonLabel name={item.owner_display_name} username={item.owner_username} /> },
            { id: 'status', label: 'Trạng thái', render: (item) => <StatusBadge status={item.status} /> },
            { id: 'pin', label: 'Hạn PIN', render: (item) => <CardExpiry status={item.pin_status} expires={item.pin_expires_at} /> },
            { id: 'key', label: 'Hạn khóa ký', render: (item) => <CardExpiry status={item.key_status} expires={item.key_expires_at} /> },
            { id: 'image', label: 'Ảnh Oracle', render: (item) => images.data?.[item.id] ?? '—' },
            { id: 'detail', label: 'Chi tiết', render: (item) => <Button variant="secondary" onClick={() => {
              setSearch({ card: item.id })
            }}>Xem chi tiết<span className="sr-only"> {item.owner_username}</span></Button> },
          ]} />
        {selected && !card && <p role="status">Không tìm thấy thẻ trong danh sách.</p>}
        {card && <Drawer open wide title={card.owner_display_name || card.owner_username} onClose={() => setSearch({})}>
          <CardDetail key={card.id} card={card} image={images.data?.[card.id]} user={user} tab={activeTab} change={changeId}
            onTab={(tab) => setSearch({ card: card.id, tab, ...(changeId ? { change: changeId } : {}) }, { replace: true })}
            onChange={(change) => setSearch({ card: card.id, tab: 'profile', ...(change ? { change } : {}) }, { replace: true })} />
        </Drawer>}
      </>
    }}</QueryView>
  </ReadPage>
}

function CardExpiry({ status, expires }: { status: CardRecord['pin_status']; expires: number }) {
  return <div className="grid gap-1"><span><StatusBadge status={status} /></span><EpochTime seconds={expires} /></div>
}

function CardDetail({ card, image, user, tab, change, onTab, onChange }: {
  card: CardRecord; image?: string; user: Me; tab: string; change?: string
  onTab: (value: string) => void; onChange: (value?: string) => void
}) {
  const { maintenance } = useSession()
  const client = useQueryClient()
  const [confirming, setConfirming] = useState(false)
  const [reasonError, setReasonError] = useState('')
  const revoke = useAdminAction()
  const revoked = card.status === 'REVOKED'
  const synced = card.revocation_synced_to_card_at
  const canWrite = canManageCards(user) && !maintenance
  function refresh() {
    for (const key of [['admin-card', card.id], ['cards'], ['card-notices'], ['admin-audit'], ['card-history', card.id]]) {
      void client.invalidateQueries({ queryKey: key })
    }
  }
  return <section className="space-y-4" aria-label="Chi tiết thẻ">
    <p className="text-sm">{card.owner_username} · Card ID <code className="break-all">{card.id}</code>
      <CopyField value={card.id} label="Card ID" /></p>
    <Tabs label="Chi tiết thẻ" value={tab} onChange={onTab} items={[
      { id: 'info', label: 'Thông tin', content: <dl className="grid gap-4 sm:grid-cols-2">
        <div><dt>Trạng thái</dt><dd><StatusBadge status={card.status} /></dd></div>
        <div><dt>Ảnh Oracle</dt><dd>{image ?? 'Chưa biết'}</dd></div>
        <div><dt>Hạn PIN</dt><dd><CardExpiry status={card.pin_status} expires={card.pin_expires_at} /></dd></div>
        <div><dt>Hạn khóa ký</dt><dd><CardExpiry status={card.key_status} expires={card.key_expires_at} /></dd></div>
      </dl> },
      { id: 'profile', label: 'Hồ sơ & ảnh', content: tab === 'profile' && <CardProfile card={card} changeId={change} onChangeId={onChange} /> },
      { id: 'policy', label: 'Chính sách', content: tab === 'policy' && <div className="space-y-4">
        {canManageCards(user) && <>
          <AdminForm key={'key-' + card.key_validity_days} title="Chu kỳ khóa ký" submitLabel="Lưu chu kỳ khóa"
            fields={[{ name: 'key_validity_days', label: 'Số ngày hiệu lực khóa', type: 'number', min: 1, max: 365, value: card.key_validity_days }]}
            action={(form) => adminApi.cardPolicy(card.id, 'rotation', Number(form.get('key_validity_days')))} onSaved={refresh} />
          <AdminForm key={'pin-' + card.pin_validity_days} title="Chu kỳ PIN" submitLabel="Lưu chu kỳ PIN"
            fields={[{ name: 'pin_validity_days', label: 'Số ngày hiệu lực PIN', type: 'number', min: 1, max: 365, value: card.pin_validity_days }]}
            action={(form) => adminApi.cardPolicy(card.id, 'pin', Number(form.get('pin_validity_days')))} onSaved={refresh} />
          <p>Chu kỳ mới áp dụng cho lần đổi khóa hoặc PIN tiếp theo.</p>
        </>}
        <CardKeys id={card.id} />
      </div> },
      { id: 'history', label: 'Lịch sử', content: tab === 'history' && <CardHistory card={card} user={user} /> },
    ]} />
    <section className="space-y-3 rounded-panel border border-danger/25 p-4" aria-labelledby="card-revocation">
      <h3 id="card-revocation" className="section-title">Thu hồi</h3>
      <dl className="space-y-2">
        <div><dt className="font-semibold">Backend đã thu hồi</dt>
          <dd>{revoked ? <><EpochTime seconds={card.revoked_at} /> · {card.revoked_reason}</> : 'Chưa thu hồi'}</dd></div>
        <div><dt className="font-semibold">Đã ghi thu hồi xuống thẻ</dt>
          <dd>{synced == null ? 'Chưa xác nhận' : <EpochTime seconds={synced} />}</dd></div>
      </dl>
      {revoked && synced == null && <p>Đồng bộ thu hồi xuống thẻ bằng ứng dụng Admin.</p>}
      {!revoked && <Button variant="danger" disabled={!canWrite} onClick={() => { setReasonError(''); setConfirming(true) }}>Thu hồi thẻ</Button>}
      <ConfirmDialog open={confirming} action="Thu hồi thẻ" confirmLabel="Xác nhận thu hồi"
        subject={card.owner_display_name || card.owner_username}
        consequence="Backend chặn sử dụng thẻ ngay sau khi thu hồi. Ứng dụng Admin ghi thu hồi xuống thẻ trong thao tác riêng."
        reasonLabel="Lý do" reasonRequired loading={revoke.pending} disabled={!canWrite || revoked}
        error={reasonError} errorDetails={revoke.error ? <ErrorBanner error={revoke.error} /> : null}
        onClose={() => setConfirming(false)} onConfirm={(reason) => {
          if (!reason) { setReasonError('Nhập lý do.'); return }
          setReasonError('')
          void revoke.run(() => adminApi.revokeCard(card.id, reason), () => { setConfirming(false); refresh() })
        }} />
    </section>
  </section>
}

function CardKeys({ id }: { id: string }) {
  const keys = useQuery({ queryKey: ['admin-card-keys', id], queryFn: ({ signal }) => adminApi.keys(id, signal) })
  return <QueryView query={keys}>{(items) => items.length ? <ReadTable label="Public key theo phiên bản"
    headings={['Phiên bản', 'Fingerprint', 'Public key', 'Bắt đầu', 'Hết hạn']}>
    {items.map((item) => <tr key={item.key_version}>
      <td>{item.key_version}</td><td><HashText hash={item.fingerprint} label="fingerprint" /></td>
      <td><HashText hash={item.public_key_hex} label="public key" /></td>
      <td><EpochTime seconds={item.valid_from} /></td><td><EpochTime seconds={item.expires_at} /></td>
    </tr>)}
  </ReadTable> : <p>Chưa có khóa công khai.</p>}</QueryView>
}

function CardHistory({ card, user }: { card: CardRecord; user: Me }) {
  const allowed = canReadAudit(user)
  const audit = useQuery({ queryKey: ['card-history', card.id], enabled: allowed,
    queryFn: async ({ signal }) => (await adminApi.audit(500, signal)).filter((event) => event.entity_type === 'card' && event.entity_id === card.id) })
  return allowed ? <QueryView query={audit}>{(items) => <DataTable label="Lịch sử thẻ" rows={items}
    rowKey={(event) => event.id} emptyMessage="Chưa có sự kiện cho thẻ trong 500 sự kiện gần nhất."
    columns={[
      { id: 'time', label: 'Thời điểm', render: (event) => <EpochTime seconds={event.created_at} /> },
      { id: 'actor', label: 'Người thực hiện', render: (event) => event.actor },
      { id: 'action', label: 'Thao tác', render: (event) => event.action },
    ]} />}</QueryView> : <p>Cần quyền đọc nhật ký để xem lịch sử thẻ.</p>
}
