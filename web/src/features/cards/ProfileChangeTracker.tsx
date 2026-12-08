import type { ProfileChange } from '@/api/endpoints/cards'
import { CopyField, EpochTime, QueryView } from '@/components/ReadUI'
import { Button } from '@/components/ui/Button'
import { InlineFeedback } from '@/components/ui/InlineFeedback'
import { changeLabels, useProfileChange } from './profile-change-query'

export function ProfileChangeTracker({ initial, onDone }: { initial: ProfileChange; onDone?: () => void }) {
  const change = useProfileChange(initial.id, initial)
  const consentUrl = new URL('/my-profile', window.location.origin)
  consentUrl.searchParams.set('change', initial.id)
  return <QueryView query={change}>{(current) => <section className="space-y-3" aria-label="Phiên sửa hồ sơ">
    <InlineFeedback state={current.status === 'COMPLETED' ? 'success' : 'info'}>{changeLabels[current.status]}</InlineFeedback>
    {current.status === 'PENDING' ? <>
      <p>Gửi liên kết cho chủ thẻ. Chủ thẻ đăng nhập bằng tài khoản của mình, mở liên kết và xác nhận PIN trong dịch vụ thẻ.</p>
      <p>Hạn xác nhận <EpochTime seconds={current.expires_at} /> <CopyField value={consentUrl.href} label="liên kết xác nhận hồ sơ" /></p>
      <Button variant="secondary" onClick={() => void change.refetch()}>Kiểm tra trạng thái</Button>
    </> : onDone && <Button variant="secondary" onClick={onDone}>Về hồ sơ hiện tại</Button>}
  </section>}</QueryView>
}
