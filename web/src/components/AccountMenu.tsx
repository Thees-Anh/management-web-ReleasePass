import { KeyRound, LogOut, UserRound } from 'lucide-react'
import { useRef, useState, type FormEvent } from 'react'
import { apiRequest, ApiError } from '@/api/client'
import { createJsonMutationIntent, mutationOptions, type MutationIntent } from '@/api/idempotency'
import { useSession } from '@/auth/session-context'
import type { components } from '@/types/generated/api'
import type { Me } from '@/types/phase-one'
import { ErrorBanner } from './ErrorBanner'
import { Button } from './ui/Button'
import { Field } from './ui/Field'
import { InlineFeedback } from './ui/InlineFeedback'
import { Modal } from './ui/Modal'
import { PersonLabel } from './ui/PersonLabel'

export function AccountMenu({ user, readOnly }: { user: Me; readOnly: boolean }) {
  const { logout } = useSession()
  const [view, setView] = useState<'account' | 'password'>()
  const [signingOut, setSigningOut] = useState(false)
  const summary = useRef<HTMLElement | null>(null)
  return <>
    <details className="relative shrink-0" onKeyDown={(event) => {
      if (event.key === 'Escape' && event.currentTarget.open) {
        event.currentTarget.open = false
        summary.current?.focus()
      }
    }}>
      <summary ref={(element) => { summary.current = element }} className="flex min-h-11 min-w-11 cursor-pointer list-none items-center justify-center gap-2 rounded-control border border-control-border px-2 hover:bg-surface-subtle">
        <UserRound size={20} aria-hidden="true" /><span className="sr-only sm:not-sr-only">Tài khoản</span>
      </summary>
      <div className="absolute end-0 z-20 mt-2 grid w-56 max-w-[80vw] gap-1 rounded-panel border border-border bg-surface p-2 shadow-lg">
        <Button variant="ghost" className="justify-start" onClick={() => setView('account')}><UserRound size={20} aria-hidden="true" /> Thông tin tài khoản</Button>
        <Button variant="ghost" className="justify-start" onClick={() => setView('password')}><KeyRound size={20} aria-hidden="true" /> Đổi mật khẩu</Button>
        <Button variant="ghost" className="justify-start" loading={signingOut} loadingLabel="Đang đăng xuất…"
          onClick={() => { setSigningOut(true); void logout() }}><LogOut size={20} aria-hidden="true" /> Đăng xuất</Button>
      </div>
    </details>
    <Modal open={view !== undefined} onClose={() => setView(undefined)} title={view === 'password' ? 'Đổi mật khẩu' : 'Thông tin tài khoản'}>
      {view === 'password' ? <PasswordForm readOnly={readOnly} /> : <PersonLabel username={user.username} />}
      <Button variant="secondary" data-initial-focus onClick={() => setView(undefined)}>Đóng</Button>
    </Modal>
  </>
}

function PasswordForm({ readOnly }: { readOnly: boolean }) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<unknown>()
  const [saved, setSaved] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const intent = useRef<MutationIntent>()
  const submitting = useRef(false)

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (readOnly || submitting.current) return
    const form = event.currentTarget
    const data = new FormData(form)
    const body: components['schemas']['PasswordChange'] = {
      current_password: String(data.get('current_password') ?? ''),
      new_password: String(data.get('new_password') ?? ''),
    }
    submitting.current = true
    setLoading(true)
    setError(undefined)
    setFieldErrors({})
    setSaved(false)
    const pending = intent.current ??= createJsonMutationIntent(body)
    try {
      await apiRequest('/auth/change-password', { method: 'POST', ...mutationOptions(pending) })
      intent.current = undefined
      form.reset()
      setSaved(true)
    } catch (failure) {
      setError(failure)
      if (failure instanceof ApiError) {
        const errors = Object.fromEntries(failure.fieldErrors.map(({ field, message }) => [field, message]))
        if (failure.code === 'PASSWORD_INVALID') errors.current_password = 'Mật khẩu hiện tại không đúng.'
        setFieldErrors(errors)
        if (failure.status >= 400 && failure.status < 500 && failure.code !== 'IDEMPOTENCY_IN_PROGRESS') intent.current = undefined
        const firstInvalid = Object.keys(errors)[0]
        if (firstInvalid) requestAnimationFrame(() => {
          const input = form.elements.namedItem(firstInvalid)
          if (input instanceof HTMLInputElement) input.focus()
        })
      }
    } finally {
      submitting.current = false
      setLoading(false)
    }
  }

  return <form className="space-y-3" onChange={() => { intent.current = undefined; setSaved(false); setFieldErrors({}) }}
    onSubmit={(event) => void changePassword(event)}>
    <fieldset disabled={loading || readOnly} className="min-w-0 space-y-3">
      <Field label="Mật khẩu hiện tại" error={fieldErrors.current_password}>
        {(props) => <input {...props} className="read-select" type="password" name="current_password"
          required autoComplete="current-password" maxLength={1024} />}
      </Field>
      <Field label="Mật khẩu mới" description="10–1024 ký tự." error={fieldErrors.new_password}>
        {(props) => <input {...props} className="read-select" type="password" name="new_password"
          required autoComplete="new-password" minLength={10} maxLength={1024} />}
      </Field>
    </fieldset>
    {error != null && <ErrorBanner error={error} />}
    <InlineFeedback state="success">{saved && 'Đã đổi mật khẩu tài khoản.'}</InlineFeedback>
    <InlineFeedback state="warning">{readOnly && 'Dịch vụ đang ở chế độ chỉ xem.'}</InlineFeedback>
    <Button type="submit" disabled={readOnly} loading={loading} loadingLabel="Đang đổi mật khẩu…">Lưu mật khẩu</Button>
  </form>
}
