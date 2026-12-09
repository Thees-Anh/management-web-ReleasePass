import { CheckCircle2, CircleHelp, CircleX } from 'lucide-react'
import { useId } from 'react'

type Service = 'online' | 'offline' | 'unknown'
const labels = { online: 'Sẵn sàng', offline: 'Mất kết nối', unknown: 'Chưa xác định' }

export function CardServiceChip({ backend, bridge, reader, mock }: {
  backend: Service; bridge: Service; reader: Service; mock?: boolean
}) {
  const id = useId()
  const services = [['Backend', backend], ['Bridge', bridge], ['Đầu đọc', reader]] as const
  const overall = services.some(([, state]) => state === 'offline') ? 'offline'
    : services.every(([, state]) => state === 'online') ? 'online' : 'unknown'
  const Icon = overall === 'online' ? CheckCircle2 : overall === 'offline' ? CircleX : CircleHelp
  return <details className="relative w-fit max-w-full">
    <summary aria-controls={id} className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-full border border-border bg-surface px-3 font-semibold">
      <Icon size={20} aria-hidden="true" className={overall === 'online' ? 'text-success' : 'text-warning'} />
      Dịch vụ thẻ <span className="sr-only">· {labels[overall]}</span>
    </summary>
    <dl id={id} className="absolute start-0 z-10 mt-2 w-52 max-w-[80vw] space-y-2 rounded-panel border border-border bg-surface p-4 shadow-lg">
      {mock && <div className="text-xs text-text-secondary">Trạng thái minh họa</div>}
      {services.map(([service, state]) => <div key={service} className="flex justify-between gap-2">
        <dt>{service}</dt><dd>{labels[state]}</dd>
      </div>)}
    </dl>
  </details>
}
