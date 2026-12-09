import { useState } from 'react'
import { Link } from 'react-router-dom'
import { getErrorGuidance } from '@/api/errors'
import { BridgeFrame, type BridgeEvent } from '@/bridge/BridgeFrame'
import type { SigningChallenge } from '@/api/endpoints/handoff'

export function ApprovalBridge({ challenge, ownerName, ownerNameFor, onReconcile, onStale }: {
  challenge: SigningChallenge; ownerName: string; ownerNameFor: (id: string) => string | undefined
  onReconcile: () => void; onStale?: (code: string) => void
}) {
  const [event, setEvent] = useState<BridgeEvent>()
  const wrongOwner = event?.error_code === 'CARD_OWNER_MISMATCH' ||
    (!!event?.owner_user_id && event.owner_user_id !== challenge.descriptor.approver_user_id)
  const wrongCard = !!event?.card_id && event.card_id !== challenge.card_id
  const terminal = wrongOwner || wrongCard || event?.card_state === 'locked'
    || ['completed', 'unknown', 'cancelled', 'failed'].includes(event?.status ?? '')
  const code = event?.error_code
  const guidance = code && getErrorGuidance(code)
  const connectedName = wrongOwner && event?.owner_user_id ? ownerNameFor(event.owner_user_id) : undefined

  return <div className="space-y-2">
    <p>Chủ thẻ được phép ký · <strong>{ownerName}</strong></p>
    {!terminal && <BridgeFrame flow={challenge.action === 'REVOKE_APPROVAL' ? 'revoke-approval' : 'sign'}
      operationId={challenge.id} reconcile={onReconcile} onStatus={(next) => {
        setEvent(next)
        if (next.error_code && ['CHALLENGE_EXPIRED', 'COMPARISON_STALE', 'VERSION_CONFLICT', 'APPROVAL_GROUP_INVALID'].includes(next.error_code)) {
          onStale?.(next.error_code)
        }
      }} />}
    {wrongOwner ? <p role="alert" className="text-destructive">Thẻ sai chủ{connectedName ? ` · ${connectedName}` : ''}. Hãy kết nối thẻ của {ownerName}.</p>
      : wrongCard ? <p role="alert" className="text-destructive">Thẻ đang kết nối khác thẻ của phiên ký.</p>
        : event?.card_state === 'locked' || code === 'CARD_LOCKED' ? <p role="alert" className="text-destructive">Thẻ đang bị khóa.</p>
          : guidance && <p role="alert" className="text-destructive">{guidance.message} {guidance.action} <code>{code}</code></p>}
    {code === 'QUOTA_INSUFFICIENT' && <Link to="/my-quota" className="read-link">Xem hạn mức ký</Link>}
    {!code && event?.status === 'cancelled' && <p role="status">Đã đóng thao tác thẻ.</p>}
    {!code && event?.status === 'failed' && <p role="alert">Thao tác thẻ chưa hoàn tất.</p>}
    {!terminal && event?.status === 'card_connected' && <p role="status">Đã kết nối thẻ của {ownerName}.</p>}
  </div>
}
