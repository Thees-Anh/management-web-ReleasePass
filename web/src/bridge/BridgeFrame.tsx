import { useEffect, useRef, useState } from 'react'
import { isMockMode } from '@/config/features'
import { Button } from '@/components/ui/Button'
import { InlineFeedback } from '@/components/ui/InlineFeedback'

export type BridgeFlow = 'enroll' | 'sign' | 'revoke-approval' | 'claim-quota' | 'change-pin' | 'profile-consent' | 'connect'
const statuses = ['ready', 'card_connected', 'completed', 'cancelled', 'failed', 'unknown'] as const
type BridgeStatus = (typeof statuses)[number]
export type BridgeEvent = {
  status: BridgeStatus | 'offline'
  card_id?: string
  owner_user_id?: string
  error_code?: string
  pin_retries_remaining?: number
  receipt_count?: number
  quota_balance?: string
  image_name?: string
  reader_name?: string
  card_state?: 'blank' | 'issued' | 'locked'
}

function frameUrl(flow: BridgeFlow, operationId: string) {
  const mock = import.meta.env.DEV && isMockMode
  const configured = import.meta.env.VITE_BRIDGE_ORIGIN || (mock ? window.location.origin : 'http://127.0.0.1:8766')
  try {
    const origin = new URL(configured).origin
    if (!/^https?:\/\//.test(origin) || (!mock && origin === window.location.origin)) return null
    const url = new URL(`${mock ? '/mock-bridge' : ''}/frame/${flow}`, origin)
    url.search = new URLSearchParams({ op: operationId, theme: 'releasepass' }).toString()
    return url
  } catch {
    return null
  }
}

type Props = {
  flow: BridgeFlow
  operationId: string
  onStatus: (event: BridgeEvent) => void
  reconcile: () => void
  allowReconnect?: boolean
}

export function BridgeFrame(props: Props) {
  return <FrameSession key={`${props.flow}:${props.operationId}`} {...props} />
}

function FrameSession({ flow, operationId, onStatus, reconcile, allowReconnect = true }: Props) {
  const url = frameUrl(flow, operationId)
  const src = url?.href
  const origin = url?.origin
  const frame = useRef<HTMLIFrameElement>(null)
  const handlers = useRef({ onStatus, reconcile })
  const [offline, setOffline] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [listening, setListening] = useState(false)

  useEffect(() => { handlers.current = { onStatus, reconcile } }, [onStatus, reconcile])
  useEffect(() => {
    function markOffline() {
      setOffline(true)
      handlers.current.onStatus({ status: 'offline' })
    }
    if (!src) { markOffline(); return }
    let finished = false
    const timeout = window.setTimeout(markOffline, 8000)
    function receive(event: MessageEvent<unknown>) {
      if (finished || event.origin !== origin || !frame.current || event.source !== frame.current.contentWindow) return
      const data = event.data
      if (!data || typeof data !== 'object') return
      const message = data as Record<string, unknown>
      const { type, version, flow: incomingFlow, operation_id, status, card_id, owner_user_id, error_code, card_state } = message
      if (type !== 'releasepass.bridge' || version !== 1 || incomingFlow !== flow || operation_id !== operationId
        || !statuses.includes(status as BridgeStatus)) return
      window.clearTimeout(timeout)
      setOffline(false)
      finished = status === 'completed' || status === 'unknown' || status === 'cancelled' || status === 'failed'
      const count = (value: unknown, max: number) =>
        typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max ? value : undefined
      handlers.current.onStatus({
        status: status as BridgeStatus,
        pin_retries_remaining: count(message.pin_retries_remaining, 3),
        receipt_count: count(message.receipt_count, 32),
        quota_balance: typeof message.quota_balance === 'string' && /^\d{1,20}$/.test(message.quota_balance)
          ? message.quota_balance : undefined,
        image_name: typeof message.image_name === 'string' ? message.image_name.split(/[\\/]/).at(-1) : undefined,
        reader_name: typeof message.reader_name === 'string' ? message.reader_name : undefined,
        card_id: typeof card_id === 'string' ? card_id : undefined,
        owner_user_id: typeof owner_user_id === 'string' ? owner_user_id : undefined,
        error_code: typeof error_code === 'string' ? error_code : undefined,
        card_state: card_state === 'blank' || card_state === 'issued' || card_state === 'locked' ? card_state : undefined,
      })
      if (status === 'completed' || status === 'unknown') handlers.current.reconcile()
    }
    window.addEventListener('message', receive)
    setListening(true)
    return () => {
      window.clearTimeout(timeout)
      window.removeEventListener('message', receive)
    }
  }, [attempt, flow, operationId, origin, src])

  return <div className="space-y-2">
    {offline && <InlineFeedback state="warning">Dịch vụ thẻ offline</InlineFeedback>}
    {offline && allowReconnect && src && <Button variant="secondary" onClick={() => {
      setOffline(false)
      setAttempt(attempt + 1)
    }}>Kết nối lại dịch vụ thẻ</Button>}
    {listening && src && <iframe key={attempt} ref={frame} src={src} title="Dịch vụ thẻ ReleasePass"
      sandbox="allow-scripts allow-same-origin" referrerPolicy="origin" hidden={offline}
      className="h-[25rem] w-full rounded-panel border border-border bg-surface" />}
  </div>
}
