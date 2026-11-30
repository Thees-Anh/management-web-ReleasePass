import { lazy, Suspense, type ReactNode } from 'react'
import { Smartphone } from 'lucide-react'
import { CopyField } from '@/components/ReadUI'
import { isMockMode } from '@/config/features'

const Simulator = import.meta.env.DEV && isMockMode
  ? lazy(() => import('@/mocks/HandoffSimulator'))
  : null

export type HandoffKind = 'sign' | 'revoke' | 'run' | 'grant'
const content = {
  grant: { title: 'Nhận hạn mức trên app', label: 'mã khoản cấp', instruction: 'Mở khoản cấp bằng mã bên dưới và thực hiện nhận trên app.' },
  sign: { title: 'Ký duyệt trên app', label: 'mã yêu cầu', instruction: 'Mở yêu cầu bằng mã bên dưới, kiểm tra nội dung và ký duyệt.' },
  revoke: { title: 'Hủy duyệt trên app', label: 'mã lượt duyệt', instruction: 'Mở lượt duyệt bằng mã bên dưới và xác nhận hủy duyệt.' },
  run: { title: 'Chạy triển khai trên app', label: 'mã triển khai', instruction: 'Mở lượt triển khai bằng mã bên dưới, kiểm tra thiết bị rồi thực hiện trên app.' },
} as const

export function HandoffPanel({ kind, id, username, onClose, simulate = true, requiresComparison, children }: {
  kind: HandoffKind; id: string; username: string; onClose?: () => void; simulate?: boolean; requiresComparison?: boolean; children?: ReactNode
}) {
  const { title, label, instruction } = content[kind]
  return <section className="panel space-y-4 border-emerald-200" aria-label={title}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="section-title"><Smartphone aria-hidden="true" size={20} /> {title}</h2>
      {onClose && <button type="button" className="read-button" onClick={onClose}>Đóng hướng dẫn</button>}
    </div>
    <div className="flex flex-wrap items-center gap-2 rounded-lg bg-emerald-50 p-3">
      <code className="break-all text-base font-semibold sm:text-lg">{id}</code><CopyField value={id} label={label} />
    </div>
    <ol className="list-decimal space-y-1 pl-5 text-sm">
      <li>Mở ứng dụng ReleasePass.</li>
      <li>Đăng nhập bằng tài khoản <strong>{username}</strong>.</li>
      <li>{instruction}</li>
    </ol>
    <p className="text-sm text-muted-foreground">Chỉ chia sẻ mã ở trên. Token là riêng cho từng phiên. Thử thách tạo trong phiên web không dùng được trong phiên app.</p>
    {children}
    {simulate && Simulator && <Suspense fallback={null}><Simulator kind={kind} id={id} requiresComparison={requiresComparison} /></Suspense>}
  </section>
}
