import { X } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from './Button'
import { Modal } from './Modal'

export function Drawer({ open, onClose, title, children, dark, wide }: {
  open: boolean; onClose: () => void; title: string; children: ReactNode; dark?: boolean; wide?: boolean
}) {
  return <Modal open={open} onClose={onClose} title={title}
    className={`ui-drawer ${wide ? 'ui-drawer-wide' : ''} ${dark ? 'workspace-nav bg-nav-background text-white' : ''}`}>
    <Button variant={dark ? 'primary' : 'secondary'} data-initial-focus onClick={onClose}>
      <X size={20} aria-hidden="true" /> Đóng
    </Button>
    {children}
  </Modal>
}
