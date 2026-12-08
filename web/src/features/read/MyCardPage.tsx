import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { features } from '@/config/features'
import { Smartphone } from 'lucide-react'
import { readApi } from '@/api/endpoints/phase-two'
import { CopyField, EmptyState, EpochTime, HashText, QueryView, ReadPage, StatusBadge } from '@/components/ReadUI'
import type { Card } from '@/types/phase-one'

const secondsPerDay = 86400

function Expiry({ label, expires, status, threshold, active }: {
  label: string
  expires: number
  status: Card['pin_status']
  threshold: number
  active: boolean
}) {
  const remaining = expires - Date.now() / 1000
  const warning = status === 'EXPIRED' || remaining <= 0 ? 'Đã hết hạn'
    : status === 'EXPIRING' || remaining <= threshold * secondsPerDay ? 'Sắp hết hạn' : null
  return <div className="rounded-lg border border-border bg-background p-4">
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-medium">{label}</h3><StatusBadge status={status} /></div>
    <p className="mt-3 text-sm text-muted-foreground">Hạn sử dụng</p>
    <p><EpochTime seconds={expires} /></p>
    {warning && active && <p className="mt-2 text-sm font-medium text-amber-900">{warning} · Mở app để kiểm tra.</p>}
  </div>
}

export function MyCardPage({ userId, changePin = false }: { userId: string; changePin?: boolean }) {
  const cards = useQuery({ queryKey: ['cards'], queryFn: ({ signal }) => readApi.cards(signal) })
  return <ReadPage title={changePin ? "Đổi PIN" : "Thẻ của tôi"}>
    {!changePin && features.profileV3 && <Link className="read-link" to="/my-profile">Hồ sơ thẻ</Link>}
    <QueryView query={cards}>{(items) => {
      const owned = items.filter((card) => card.owner_id === userId)
      if (owned.length === 0) return <section className="panel"><EmptyState>Bạn chưa có thẻ.</EmptyState></section>
      return <div className="space-y-4">{owned.map((card) =>
        <section key={card.id} className="panel space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="section-title">Thông tin thẻ</h2><StatusBadge status={card.status} />
          </div>
          <dl className="grid gap-4 sm:grid-cols-2">
            <div><dt className="text-sm text-muted-foreground">Card ID</dt><dd className="break-all font-mono text-sm">{card.id}<CopyField value={card.id} label="Card ID" /></dd></div>
            <div><dt className="text-sm text-muted-foreground">Phiên bản khóa</dt><dd>{card.key_version}</dd></div>
            <div><dt className="text-sm text-muted-foreground">Fingerprint</dt><dd><HashText hash={card.fingerprint} label="fingerprint" /></dd></div>
          </dl>
          <div className="grid gap-3 sm:grid-cols-2">
            <Expiry label="Khóa ký" expires={card.key_expires_at} status={card.key_status} threshold={30} active={card.status === 'ACTIVE'} />
            <Expiry label="PIN" expires={card.pin_expires_at} status={card.pin_status} threshold={14} active={card.status === 'ACTIVE'} />
          </div>
        </section>)}</div>
    }}</QueryView>
    <div className="panel flex items-start gap-3">
      <Smartphone aria-hidden="true" className="shrink-0 text-accent-strong" size={20} />
      <p>{changePin ? "Mở ứng dụng ReleasePass bằng tài khoản này và chọn Đổi PIN." : "Mở ứng dụng ReleasePass bằng tài khoản này để quản lý thẻ và PIN. Kiểm tra hạn khóa ký và PIN trước khi ký duyệt."}</p>
    </div>
  </ReadPage>
}
