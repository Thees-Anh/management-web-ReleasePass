import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { adminApi } from '@/api/endpoints/extended/admin'
import { readApi } from '@/api/endpoints/extended/phase-two'
import { canManageCards } from '@/auth/permissions'
import { useSession } from '@/auth/session-context'
import { ErrorBanner } from '@/components/ErrorBanner'
import { CopyField, EmptyState, EpochTime, HashText, QueryView, ReadPage, ReadTable, StatusBadge } from '@/components/ReadUI'
import { ReasonDialog } from '@/features/handoff/ReasonDialog'
import type { Card, Me } from '@/types/phase-one'
import { AdminForm } from './AdminForm'
import { useAdminAction } from './useAdminAction'

export function CardsPage({ user }: { user: Me }) {
  const [selected, select] = useState('')
  const cards = useQuery({ queryKey: ['cards'], queryFn: ({ signal }) => readApi.cards(signal), enabled: canManageCards(user) })
  return <ReadPage title="Thẻ và chính sách">
    <section className="panel space-y-3">
      <h2 className="section-title">Cấp thẻ mới</h2>
      <ol className="list-decimal space-y-1 pl-5 text-sm">
        <li>Mở ứng dụng ReleasePass trên máy làm việc tin cậy và đăng nhập tài khoản Admin.</li>
        <li>Chọn người có vai trò Approver, đặt chính sách và hoàn tất cấp thẻ trong cùng phiên app.</li>
      </ol>
    </section>
    <section className="panel space-y-3">
      <h2 className="section-title">Danh sách thẻ</h2>
      <QueryView query={cards}>{(items) => items.length === 0 ? <EmptyState>Chưa có thẻ đăng ký.</EmptyState> :
        <ReadTable label="Danh sách thẻ" headings={['Mã thẻ', 'Mã chủ thẻ', 'Trạng thái thẻ', 'Khóa ký', 'PIN', 'Chi tiết']}>
          {items.map((item) => <tr key={item.id}>
            <td><code>{item.id}</code></td><td><code>{item.owner_id}</code></td>
            <td><StatusBadge status={item.status} /></td><td><StatusBadge status={item.key_status} /></td>
            <td><StatusBadge status={item.pin_status} /></td><td>
              <button type="button" className="read-button whitespace-nowrap" aria-pressed={selected === item.id}
                onClick={() => select(item.id)}>Xem thẻ</button>
            </td>
          </tr>)}
        </ReadTable>}</QueryView>
    </section>
    {selected && canManageCards(user) && <CardDetail key={selected} id={selected} />}
  </ReadPage>
}

function CardDetail({ id }: { id: string }) {
  const card = useQuery({ queryKey: ['admin-card', id], queryFn: ({ signal }) => adminApi.card(id, signal) })
  const keys = useQuery({ queryKey: ['admin-card-keys', id], queryFn: ({ signal }) => adminApi.keys(id, signal) })
  return <section className="panel space-y-4" aria-label="Chi tiết thẻ">
    <h2 className="section-title">Chi tiết thẻ</h2>
    <QueryView query={card}>{(item) => <CardSettings item={item} />}</QueryView>
    <h3 className="font-semibold">Public key theo phiên bản</h3>
    <QueryView query={keys}>{(items) => items.length === 0 ? <EmptyState>Chưa có khóa công khai.</EmptyState> :
      <ReadTable label="Public key theo phiên bản" headings={['Phiên bản', 'Fingerprint', 'Public key', 'Bắt đầu', 'Hết hạn']}>
        {items.map((item) => <tr key={item.key_version}>
          <td>{item.key_version}</td><td><HashText hash={item.fingerprint} label="fingerprint" /></td>
          <td><HashText hash={item.public_key_hex} label="public key" /></td>
          <td><EpochTime seconds={item.valid_from} /></td><td><EpochTime seconds={item.expires_at} /></td>
        </tr>)}
      </ReadTable>}</QueryView>
  </section>
}

function CardSettings({ item }: { item: Card }) {
  const client = useQueryClient()
  const { maintenance } = useSession()
  const revoke = useAdminAction()
  const [confirming, confirm] = useState(false)
  function refresh() {
    for (const key of [['admin-card', item.id], ['cards'], ['card-notices'], ['admin-audit']]) {
      void client.invalidateQueries({ queryKey: key })
    }
  }
  const revoked = item.status === 'REVOKED'
  const synced = item.revocation_synced_to_card_at
  return <div className="space-y-4">
    <p className="font-mono text-sm"><code className="break-all">{item.id}</code><CopyField value={item.id} label="mã thẻ" /></p>
    <dl className="grid gap-3 sm:grid-cols-2">
      <div><dt className="text-sm text-muted-foreground">Trạng thái trên hệ thống</dt>
        <dd>{revoked ? 'Đã thu hồi trên hệ thống' : 'Đang hoạt động'}</dd>
        {revoked && <dd className="text-sm text-muted-foreground"><EpochTime seconds={item.revoked_at} /> · {item.revoked_reason}</dd>}
      </div>
      <div><dt className="text-sm text-muted-foreground">Trạng thái ghi vào thẻ</dt>
        <dd>{synced === null ? 'Chưa xác nhận' : 'Đã ghi vào thẻ'}</dd>
        {synced !== null && <dd className="text-sm text-muted-foreground"><EpochTime seconds={synced} /></dd>}
      </div>
      <div><dt className="text-sm text-muted-foreground">Hạn khóa ký</dt><dd><StatusBadge status={item.key_status} /> <EpochTime seconds={item.key_expires_at} /></dd></div>
      <div><dt className="text-sm text-muted-foreground">Hạn PIN</dt><dd><StatusBadge status={item.pin_status} /> <EpochTime seconds={item.pin_expires_at} /></dd></div>
    </dl>
    <div className="grid gap-3 lg:grid-cols-2">
      <AdminForm key={'key-' + item.key_validity_days} title="Chu kỳ khóa ký" submitLabel="Lưu chu kỳ khóa"
        fields={[{ name: 'key_validity_days', label: 'Số ngày hiệu lực khóa', type: 'number', min: 1, max: 365, value: item.key_validity_days }]}
        action={(form) => adminApi.cardPolicy(item.id, 'rotation', Number(form.get('key_validity_days')))} onSaved={refresh} />
      <AdminForm key={'pin-' + item.pin_validity_days} title="Chu kỳ PIN" submitLabel="Lưu chu kỳ PIN"
        fields={[{ name: 'pin_validity_days', label: 'Số ngày hiệu lực PIN', type: 'number', min: 1, max: 365, value: item.pin_validity_days }]}
        action={(form) => adminApi.cardPolicy(item.id, 'pin', Number(form.get('pin_validity_days')))} onSaved={refresh} />
    </div>
    <p className="text-sm text-muted-foreground">Chu kỳ mới áp dụng cho lần đổi khóa hoặc PIN tiếp theo.</p>
    {!revoked && <button type="button" className="read-button" disabled={!!maintenance} onClick={() => confirm(true)}>Thu hồi thẻ</button>}
    {confirming && <ReasonDialog title="Thu hồi thẻ" confirmLabel="Xác nhận thu hồi" pending={revoke.pending}
      disabled={!!maintenance || revoked} onClose={() => confirm(false)}
      onSubmit={(reason) => void revoke.run(() => adminApi.revokeCard(item.id, reason), () => { confirm(false); refresh() })}>
      <p className="text-sm text-muted-foreground">Thao tác có hiệu lực trên hệ thống. Việc ghi vào thẻ được thực hiện trên app Admin.</p>
      {revoke.error ? <ErrorBanner error={revoke.error} /> : null}
    </ReasonDialog>}
  </div>
}
