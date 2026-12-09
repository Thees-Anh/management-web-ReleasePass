import { FrozenBanner } from '@/features/extended/FrozenBanner'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Menu, ShieldCheck } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation, useMatch, useNavigate } from 'react-router-dom'
import { apiJson, ApiError, setBackendReadOnly } from '@/api/client'
import { projectsApi } from '@/api/endpoints/phase-one'
import { canReadProject } from '@/auth/permissions'
import { useSession } from '@/auth/session-context'
import { isMockMode } from '@/config/features'
import { buildMenu, type MenuLink } from '@/navigation/menu'
import type { HealthResponse } from '@/types'
import type { Me, Project, Role } from '@/types/phase-one'
import { AccountMenu } from './AccountMenu'
import { ErrorBanner } from './ErrorBanner'
import { MaintenanceBanner } from './MaintenanceBanner'
import { ProjectSwitcher } from './ProjectSwitcher'
import { Button } from './ui/Button'
import { CardServiceChip } from './ui/CardServiceChip'
import { Drawer } from './ui/Drawer'
import { PageState } from './ui/PageState'

export type Workspace = { user: Me; project: Project | undefined; readOnly?: boolean }

export function WorkspaceLayout({ user }: { user: Me }) {
  const client = useQueryClient()
  const { maintenance } = useSession()
  const [menuOpen, setMenuOpen] = useState(false)
  const projects = useQuery({
    queryKey: ['projects'],
    queryFn: ({ signal }) => projectsApi.list(signal),
  })
  const health = useQuery({
    queryKey: ['backend-health'],
    queryFn: ({ signal }) => apiJson<HealthResponse>('/health', { authenticated: false, signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]) }),
    refetchInterval: 10_000,
  })
  const projectOffline = projects.error instanceof ApiError && projects.error.code === 'BACKEND_UNAVAILABLE'
  const offline = health.isError || projectOffline
  const readOnly = offline || !!maintenance
  useLayoutEffect(() => {
    setBackendReadOnly(offline)
    return () => setBackendReadOnly(false)
  }, [offline])
  useEffect(() => {
    const media = window.matchMedia('(min-width: 768px)')
    function closeAtDesktop(event: MediaQueryListEvent) {
      if (event.matches) setMenuOpen(false)
    }
    media.addEventListener('change', closeAtDesktop)
    return () => media.removeEventListener('change', closeAtDesktop)
  }, [])

  const navigate = useNavigate()
  const location = useLocation()
  const projectRoute = useMatch('/projects/:id/*')
  const adminProjectRoute = useMatch('/admin/projects/:id/*')
  const editedForms = useRef(new Set<HTMLFormElement>())
  const [selected, select] = useState<string>()
  const allowed = projects.data?.filter((item) => canReadProject(user, item.id))
  const deploymentProject = /^\/deployments(?:\/[^/]+)?$/.test(location.pathname) ? new URLSearchParams(location.search).get('project') : null
  const inboxProject = location.pathname === '/approvals/inbox' ? new URLSearchParams(location.search).get('project') : null
  const routeProject = projectRoute?.params.id ?? adminProjectRoute?.params.id ?? deploymentProject ?? inboxProject
  const project = allowed?.find((item) => item.id === routeProject)
    ?? allowed?.find((item) => item.id === selected) ?? allowed?.[0]

  function changeProject(id: string) {
    if (id === project?.id) return
    const hasEditedForm = [...editedForms.current].some((form) => form.isConnected)
    if (hasEditedForm && !window.confirm('Rời dự án và bỏ thay đổi chưa gửi?')) return
    editedForms.current.clear()
    select(id)
    void client.invalidateQueries({ predicate: ({ queryKey }) => queryKey.includes(id) || queryKey.includes(project?.id ?? '') })
    void client.invalidateQueries({ queryKey: ['me'] })
    if (projectRoute || adminProjectRoute) navigate(location.pathname.replace(routeProject ?? '', id) + location.search)
    else if (inboxProject) navigate(`/approvals/inbox?project=${id}`)
    else if (deploymentProject || location.pathname.startsWith('/deployments/')) navigate('/deployments')
    else if (location.pathname.startsWith('/requests/')) navigate('/dashboard')
  }

  const menu = buildMenu(user, project?.id)
  const adminPage = user.is_admin && location.pathname.startsWith('/admin')
  const role = adminPage ? 'Admin · Toàn hệ thống' : describeRole(user, project?.id) || (user.is_admin ? 'Admin' : '')
  const navigation = (onNavigate?: () => void) => <nav aria-label="Điều hướng chính" className="space-y-4">
    {menu.map(({ title, links }) => <NavGroup key={title} title={title} links={links} onNavigate={onNavigate} />)}
  </nav>

  return (
    <div className="workspace">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:z-20 focus:bg-surface focus:p-3">Đến nội dung chính</a>
      <aside className="workspace-sidebar workspace-nav bg-nav-background px-3 pb-6 text-white">
        <NavLink to="/dashboard" aria-label="ReleasePass" title="ReleasePass" className="flex h-[72px] items-center gap-3 rounded-control px-3">
          <ShieldCheck aria-hidden="true" size={24} className="shrink-0 text-nav-focus" />
          <span className="nav-label text-base font-bold">ReleasePass</span>
        </NavLink>
        {navigation()}
      </aside>
      <Drawer open={menuOpen} onClose={() => setMenuOpen(false)} title="ReleasePass" dark>
        {navigation(() => setMenuOpen(false))}
      </Drawer>
      <div className="flex min-w-0 flex-col">
        <header className="flex h-[72px] items-center gap-2 border-b border-border bg-surface px-3 sm:gap-4 sm:px-6 xl:px-8">
          <Button variant="secondary" aria-label="Mở điều hướng" aria-haspopup="dialog" className="px-0 md:hidden" onClick={() => setMenuOpen(true)}>
            <Menu size={22} aria-hidden="true" />
          </Button>
          <ProjectSwitcher projects={allowed?.map((item) => ({ ...item, roles: describeRole(user, item.id) }))} value={project?.id ?? ''} loading={projects.isPending} onChange={changeProject} />
          {role && <span title={role} className="sr-only min-[320px]:not-sr-only max-w-[28%] shrink-0 rounded-full bg-primary-soft px-2 py-1 text-xs font-semibold text-primary-hover">{role}</span>}
          <AccountMenu user={user} />
        </header>
        <main onChangeCapture={(event) => {
          if (event.target instanceof HTMLElement) {
            const form = event.target.closest('form')
            if (form) editedForms.current.add(form)
          }
        }} onResetCapture={(event) => {
          if (event.target instanceof HTMLFormElement) editedForms.current.delete(event.target)
        }} id="main-content" tabIndex={-1} className="mx-auto w-full min-w-0 max-w-[1440px] flex-1 space-y-6 p-3 min-[320px]:p-6 xl:p-8">
          <CardServiceChip backend={offline ? 'offline' : health.data?.status === 'ok' ? 'online' : 'unknown'}
            bridge={isMockMode ? 'online' : 'unknown'} reader={isMockMode ? 'online' : 'unknown'} mock={isMockMode} />
          <MaintenanceBanner />
          {offline && <PageState state="offline" action={<Button variant="secondary" className="mt-2"
            loading={health.isFetching || projects.isFetching} loadingLabel="Đang tải lại…"
            onClick={() => { void client.refetchQueries({ type: 'active' }) }}>Tải lại</Button>} />}
          {!offline && projects.isRefetching && <PageState state="refreshing" />}
          {(projectRoute || adminProjectRoute || ['/dashboard', '/deployments', '/admin/environments', '/admin/projects'].includes(location.pathname)) && <FrozenBanner projectId={project?.id} />}
          {projects.isError && !projectOffline ? <ErrorBanner error={projects.error} /> : projects.isPending
            ? <PageState state="loading" message="Đang tải dự án…" />
            : (!projectOffline || projects.data) && <Outlet key={project?.id} context={{ user, project, readOnly } satisfies Workspace} />}
        </main>
      </div>
    </div>
  )
}

const roleNames: Record<Role, string> = { DEVELOPER: 'Developer', APPROVER: 'Approver' }

function describeRole(user: Me, projectId: string | undefined) {
  return user.projects.find((item) => item.project_id === projectId)?.roles.map((role) => roleNames[role]).join(' · ') ?? ''
}

function NavGroup({ title, links, onNavigate }: { title?: string; links: MenuLink[]; onNavigate?: () => void }) {
  return (
    <div>
      {title && <p className="nav-group-title px-3 pb-2 text-xs font-semibold text-sidebar-muted">{title}</p>}
      <ul className="space-y-1">
        {links.map(({ to, label, icon: Icon, children }) => <li key={to}>
          <NavLink to={to} end title={label} aria-label={label} onClick={onNavigate} className={({ isActive }) =>
            `flex min-h-11 items-center gap-3 rounded-control px-3 text-sm transition-colors duration-150 ${isActive
              ? 'bg-primary font-semibold text-white'
              : 'font-medium text-sidebar-foreground hover:bg-sidebar-hover hover:text-white'}`}>
            <Icon aria-hidden="true" size={22} className="shrink-0" /><span className="nav-label">{label}</span>
          </NavLink>
          {children && <div className="nav-children mt-1 ps-4"><NavGroup links={children} onNavigate={onNavigate} /></div>}
        </li>)}
      </ul>
    </div>
  )
}
