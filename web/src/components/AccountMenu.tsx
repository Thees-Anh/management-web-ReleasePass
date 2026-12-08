import { KeyRound, LogOut, UserRound } from 'lucide-react'
import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useSession } from '@/auth/session-context'
import type { Me } from '@/types/phase-one'
import { Button } from './ui/Button'
import { Modal } from './ui/Modal'
import { PersonLabel } from './ui/PersonLabel'

export function AccountMenu({ user }: { user: Me }) {
  const { logout } = useSession()
  const [view, setView] = useState(false)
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
        <Button variant="ghost" className="justify-start" onClick={() => setView(true)}><UserRound size={20} aria-hidden="true" /> Thông tin tài khoản</Button>
        <Link className="read-button justify-start" to="/change-password" onClick={() => {
          const menu = summary.current?.parentElement
          if (menu instanceof HTMLDetailsElement) menu.open = false
        }}><KeyRound size={20} aria-hidden="true" /> Đổi mật khẩu</Link>
        <Button variant="ghost" className="justify-start" loading={signingOut} loadingLabel="Đang đăng xuất…"
          onClick={() => { setSigningOut(true); void logout() }}><LogOut size={20} aria-hidden="true" /> Đăng xuất</Button>
      </div>
    </details>
    <Modal open={view} onClose={() => setView(false)} title="Thông tin tài khoản">
      <PersonLabel username={user.username} />
      <Button variant="secondary" data-initial-focus onClick={() => setView(false)}>Đóng</Button>
    </Modal>
  </>
}
