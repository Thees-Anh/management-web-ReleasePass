import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { developerApi } from '@/api/endpoints/extended/developer'
import { useSession } from '@/auth/session-context'
import type { Me } from '@/types/phase-one'
import type { ReleaseRequest } from '@/types/phase-one'
import { RequestEditor } from './RequestEditor'

export function CreateRequest({ projectId, projectName, user, rollbackTarget, rollbackEnvironment }: {
  projectId: string; projectName: string; user: Me; rollbackTarget?: string; rollbackEnvironment?: string
}) {
  const [open, setOpen] = useState(false)
  const { maintenance } = useSession()
  const navigate = useNavigate()
  const client = useQueryClient()

  function created(result: ReleaseRequest) {
    client.setQueryData(['release-request', result.id], result)
    void client.invalidateQueries({ queryKey: ['release-requests', projectId] })
    void client.invalidateQueries({ queryKey: ['project-history', projectId] })
    navigate(`/requests/${result.id}`)
  }

  return open ? <RequestEditor projectId={projectId} projectName={projectName} user={user}
    rollbackTargetId={rollbackTarget} rollbackEnvironment={rollbackEnvironment} action={rollbackTarget ? developerApi.rollback : developerApi.create}
    onCancel={() => setOpen(false)} onSuccess={created} />
    : <button type="button" className="read-button" disabled={!!maintenance} aria-expanded={open}
      onClick={() => setOpen(true)}>{rollbackTarget ? 'Tạo rollback' : 'Tạo yêu cầu'}</button>
}
