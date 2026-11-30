import { useSession } from '@/auth/session-context'
import { ErrorBanner } from './ErrorBanner'

export function MaintenanceBanner() {
  const { maintenance } = useSession()
  return maintenance ? <ErrorBanner error={maintenance} /> : null
}
