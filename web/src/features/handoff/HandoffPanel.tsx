import { lazy, Suspense } from 'react'
import { Smartphone } from 'lucide-react'
import { CopyField } from '@/components/ReadUI'
import { isMockMode } from '@/config/features'

const Simulator = import.meta.env.DEV && isMockMode
  ? lazy(() => import('@/mocks/HandoffSimulator'))
  : null

export function HandoffPanel({ id, username, onClose, simulateLabel }: {
  id: string; username: string; onClose: () => void; simulateLabel: string
}) {
  const title = 'Chạy triển khai trên app'
  return <section className="panel space-y-4 border-border" aria-label={title}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="section-title"><Smartphone aria-hidden="true" size={20} /> {title}</h2>
      <button type="button" className="read-button" onClick={onClose}>Đóng hướng dẫn</button>
    </div>
    <div className="flex flex-wrap items-center gap-2 rounded-xl bg-accent-soft p-3">
      <code className="break-all text-base font-semibold sm:text-lg">{id}</code><CopyField value={id} label="mã triển khai" />
    </div>
    <ol className="list-decimal space-y-1 pl-5 text-sm">
      <li>Mở ứng dụng ReleasePass.</li>
      <li>Đăng nhập bằng tài khoản <strong>{username}</strong>.</li>
      <li>Mở lượt triển khai bằng mã bên dưới, kiểm tra thiết bị rồi thực hiện trên app.</li>
    </ol>
    <p className="text-sm text-muted-foreground">Chỉ chia sẻ mã ở trên. Token là riêng cho từng phiên. Thử thách tạo trong phiên web không dùng được trong phiên app.</p>
    {Simulator && <Suspense fallback={null}><Simulator id={id} label={simulateLabel} /></Suspense>}
  </section>
}
