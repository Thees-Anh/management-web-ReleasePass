import { FrozenBanner } from '@/features/extended/FrozenBanner'
import { useQuery } from '@tanstack/react-query'
import { Activity, Archive, ClipboardCheck, FileText, Folder, LayoutDashboard, LogOut, Package, ShieldCheck, User, Users } from 'lucide-react'
import { useState } from 'react'
import { NavLink, Outlet, useLocation, useMatch, useNavigate } from 'react-router-dom'
import { projectsApi } from '@/api/endpoints/extended/phase-one'
import { canManageUsers, canReadProject, hasAnyProjectRole } from '@/auth/permissions'
import { useSession } from '@/auth/session-context'
import { features } from '@/config/features'
import type { Me, Project } from '@/types/phase-one'
import { ErrorBanner } from './ErrorBanner'
import { MaintenanceBanner } from './MaintenanceBanner'
import { ProjectSwitcher } from './ProjectSwitcher'

export type Workspace = { user: Me; project: Project | undefined }

export function WorkspaceLayout({ user }: { user: Me }) {
  const { logout } = useSession()
  const [signingOut, setSigningOut] = useState(false)
  const projects = useQuery({
    queryKey: ['projects'],
    queryFn: ({ signal }) => projectsApi.list(signal),
  })
  const navigate = useNavigate()
  const location = useLocation()
  const projectRoute = useMatch('/projects/:id/*')
  const adminProjectRoute = useMatch('/admin/projects/:id/*')
  const [selected, select] = useState<string>()
  const allowed = projects.data?.filter((item) => canReadProject(user, item.id))
  const routeProject = projectRoute?.params.id ?? adminProjectRoute?.params.id
  const project = allowed?.find((item) => item.id === routeProject)
    ?? allowed?.find((item) => item.id === selected) ?? allowed?.[0]

  function changeProject(id: string) {
    select(id)
    if (routeProject) navigate(location.pathname.replace(`/${routeProject}/`, `/${id}/`))
  }

  const mainLinks = [
    { to: '/dashboard', label: 'Tổng quan', icon: LayoutDashboard },
    ...(project ? [
      { to: `/projects/${project.id}/artifacts`, label: 'Kho APK', icon: Package },
      { to: `/projects/${project.id}/requests`, label: 'Yêu cầu phát hành', icon: FileText },
      { to: '/deployments', label: 'Triển khai', icon: Activity },
      { to: `/projects/${project.id}/history`, label: 'Lịch sử và rollback', icon: Archive },
    ] : []),
    ...(hasAnyProjectRole(user, 'APPROVER') ? [{ to: '/approvals/inbox', label: 'Hàng chờ duyệt', icon: ClipboardCheck }] : []),
  ]
  const accountLinks = [
    { to: '/my-card', label: 'Thẻ của tôi', icon: ShieldCheck },
    { to: '/my-receipts', label: 'Biên nhận đã lưu', icon: Archive },
    { to: '/my-profile', label: 'Hồ sơ', icon: User },
    ...(features.quota ? [{ to: '/my-quota', label: 'Hạn mức ký', icon: ClipboardCheck }] : []),
  ]
  const adminLinks = [
    { to: '/admin/users', label: 'Người dùng', icon: Users },
    { to: '/admin/projects', label: 'Dự án và phân quyền', icon: Folder },
    { to: '/admin/cards', label: 'Thẻ và chính sách', icon: ShieldCheck },
    { to: '/admin/environments', label: 'Môi trường và runner', icon: Activity },
    { to: '/admin/audit', label: 'Audit', icon: FileText },
    ...(features.quotaGrants ? [{ to: '/admin/quota-grants', label: 'Cấp hạn mức', icon: ClipboardCheck }] : []),
  ]

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[15rem_minmax(0,1fr)]">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:z-10 focus:bg-white focus:p-3">Đến nội dung chính</a>
      <aside className="border-b border-border bg-white md:min-h-dvh md:border-r md:border-b-0">
        <NavLink to="/dashboard" className="flex min-h-16 items-center gap-3 px-5 text-lg font-semibold">
          <ShieldCheck aria-hidden="true" className="size-8 rounded-lg bg-primary p-1.5 text-white" />
          ReleasePass
        </NavLink>
        <nav aria-label="Điều hướng chính" className="space-y-4 px-3 pb-4">
          <NavGroup links={mainLinks} />
          <NavGroup title="Tài khoản" links={accountLinks} />
          {canManageUsers(user) && <NavGroup title="Quản trị" links={adminLinks} />}
        </nav>
      </aside>
      <div className="min-w-0">
        <header className="flex min-h-16 flex-wrap items-center justify-between gap-3 border-b border-border bg-white px-5 py-2 lg:px-8">
          <ProjectSwitcher projects={allowed} value={project?.id ?? ''} loading={projects.isPending} onChange={changeProject} />
          <div className="flex items-center gap-3">
            <span className="rounded-full bg-muted px-3 py-1 text-sm font-medium">{user.username}</span>
            <button type="button" disabled={signingOut} className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-border px-3 text-sm hover:bg-muted"
              onClick={() => { setSigningOut(true); void logout() }}>
              <LogOut aria-hidden="true" size={16} /> Đăng xuất
            </button>
          </div>
        </header>
        <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-7xl space-y-5 p-5 lg:p-8">
          <MaintenanceBanner />
          {(projectRoute || adminProjectRoute || ['/dashboard', '/deployments', '/admin/environments', '/admin/projects'].includes(location.pathname)) && <FrozenBanner projectId={project?.id} />}
          {projects.isError ? <ErrorBanner error={projects.error} /> : projects.isPending
            ? <p role="status">Đang tải dự án…</p>
            : <Outlet context={{ user, project } satisfies Workspace} />}
        </main>
      </div>
    </div>
  )
}

function NavGroup({ title, links }: { title?: string; links: { to: string; label: string; icon: typeof Activity }[] }) {
  return (
    <div>
      {title && <p className="px-3 pb-1 text-sm font-medium text-muted-foreground">{title}</p>}
      <ul className="flex flex-wrap gap-1 md:flex-col">
        {links.map(({ to, label, icon: Icon }) => <li key={to}>
          <NavLink to={to} end className={({ isActive }) =>
            `flex min-h-11 items-center gap-2.5 rounded-lg px-3 text-sm font-medium ${isActive ? 'bg-emerald-50 text-emerald-900' : 'text-slate-700 hover:bg-muted'}`}>
            <Icon aria-hidden="true" size={17} className="shrink-0" /> {label}
          </NavLink>
        </li>)}
      </ul>
    </div>
  )
}
