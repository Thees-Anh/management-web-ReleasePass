import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import type { ProfileChange } from '@/api/endpoints/cards'
import { cardLabApi } from '@/api/endpoints/extended/card-lab'
import { useSession } from '@/auth/session-context'
import { BridgeFrame, type BridgeEvent } from '@/bridge/BridgeFrame'
import { ErrorBanner } from '@/components/ErrorBanner'
import { EpochTime, QueryView, ReadPage } from '@/components/ReadUI'
import { Button } from '@/components/ui/Button'
import { InlineFeedback } from '@/components/ui/InlineFeedback'
import { isMockMode } from '@/config/features'
import { useAdminAction } from '@/features/admin/useAdminAction'
import { changeLabels, useProfileChange } from './profile-change-query'
import { profileKeys, profileLabels } from './profile-fields'

export function ProfileConsentPage({ id, ownerId }: { id: string; ownerId: string }) {
  const query = useProfileChange(id)
  return <ReadPage title="Xác nhận sửa hồ sơ">
    <QueryView query={query}>{(change) => change.descriptor.owner_user_id === ownerId
      ? <ConsentDetails change={change} reconcile={() => void query.refetch()} />
      : <InlineFeedback state="warning">Hãy đăng nhập bằng tài khoản của chủ thẻ để xác nhận.</InlineFeedback>}
    </QueryView>
  </ReadPage>
}

function ConsentDetails({ change, reconcile }: { change: ProfileChange; reconcile: () => void }) {
  const client = useQueryClient()
  const { maintenance } = useSession()
  const [opened, setOpened] = useState(false)
  const [event, setEvent] = useState<BridgeEvent>()
  const authorize = useAdminAction()
  const terminal = event && ['completed', 'unknown', 'failed', 'cancelled'].includes(event.status)
  const wrongCard = event?.error_code === 'CARD_OWNER_MISMATCH' || event?.error_code === 'CARD_LOCKED'
    || (event?.card_id && event.card_id !== change.card_id)
    || (event?.owner_user_id && event.owner_user_id !== change.descriptor.owner_user_id)
  function check() {
    reconcile()
    void client.invalidateQueries({ queryKey: ['my-profile'] })
  }
  return <section className="panel space-y-4">
    <InlineFeedback state={change.status === 'COMPLETED' ? 'success' : 'info'}>{changeLabels[change.status]}</InlineFeedback>
    {change.fields && <dl className="grid gap-3 sm:grid-cols-2">{profileKeys.map((key) =>
      <div key={key}><dt>{profileLabels[key]}</dt><dd>{change.fields?.[key] || 'Trống'}</dd></div>)}</dl>}
    {change.photo && <p>Phiên này có ảnh hồ sơ thay thế. Dịch vụ thẻ xác nhận nội dung ảnh.</p>}
    {change.status === 'PENDING' && <>
      <p>Hạn xác nhận <EpochTime seconds={change.expires_at} /></p>
      {!opened && <Button loading={authorize.pending} disabled={!!maintenance} onClick={() => {
        if (isMockMode) void authorize.run(() => cardLabApi.authorizeConsent(change.id), () => setOpened(true))
        else setOpened(true)
      }}>Mở dịch vụ xác nhận PIN</Button>}
      {authorize.error ? <ErrorBanner error={authorize.error} /> : null}
      {opened && !terminal && !wrongCard && <BridgeFrame flow="profile-consent" operationId={change.id}
        onStatus={setEvent} reconcile={check} />}
      {wrongCard && <InlineFeedback state="warning">Dịch vụ thẻ báo sai chủ thẻ hoặc thẻ đã khóa.</InlineFeedback>}
      {terminal && !wrongCard && <InlineFeedback state="warning">
        {event.status === 'cancelled' ? 'Đã hủy thao tác trên dịch vụ thẻ.' : 'Đang chờ kết quả xác nhận từ backend.'}
      </InlineFeedback>}
      {(terminal || wrongCard) && <Button variant="secondary" onClick={check}>Kiểm tra trạng thái</Button>}
    </>}
  </section>
}
