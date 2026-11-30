import { useEffect, useId, useRef, useState, type ReactNode } from 'react'

export function ReasonDialog({ title, confirmLabel, pending, disabled, children, onClose, onSubmit }: {
  title: string; confirmLabel: string; pending: boolean; disabled?: boolean; children?: ReactNode
  onClose: () => void; onSubmit: (reason: string) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const id = useId()
  const [reason, setReason] = useState('')
  const [invalid, setInvalid] = useState(false)

  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => { element?.close() }
  }, [])

  return <dialog ref={dialog} aria-labelledby={id + 'title'} onCancel={(event) => {
    event.preventDefault()
    if (!pending) onClose()
  }} className="m-auto w-[min(30rem,calc(100%-2rem))] rounded-xl border border-border bg-white p-6 backdrop:bg-slate-950/50">
    <form className="space-y-4" noValidate onSubmit={(event) => {
      event.preventDefault()
      if (pending || disabled) return
      if (!reason.trim()) { setInvalid(true); return }
      onSubmit(reason.trim())
    }}>
      <h2 id={id + 'title'} className="text-xl font-semibold">{title}</h2>
      <div>
        <label htmlFor={id + 'reason'} className="block text-sm font-medium">Lý do</label>
        <textarea id={id + 'reason'} className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2"
          rows={3} required disabled={pending} aria-invalid={invalid} aria-describedby={invalid ? id + 'error' : undefined}
          value={reason} onChange={(event) => { setReason(event.target.value); setInvalid(false) }} />
        {invalid && <p id={id + 'error'} className="text-sm text-destructive">Nhập lý do.</p>}
      </div>
      {children}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="read-button" disabled={pending || disabled}>{pending ? 'Đang gửi…' : confirmLabel}</button>
        <button type="button" className="read-button" disabled={pending} onClick={onClose}>Hủy</button>
      </div>
    </form>
  </dialog>
}
