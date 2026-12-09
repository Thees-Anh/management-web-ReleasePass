import { Activity, Archive, ClipboardCheck, FileText, Folder, LayoutDashboard, Package, ShieldCheck, Users, type LucideIcon } from 'lucide-react'
import { canReadProject, hasAnyProjectRole, hasProjectCapability, hasSystemCapability } from '@/auth/permissions'
import type { Me } from '@/types/phase-one'

export type MenuLink = { to: string; label: string; icon: LucideIcon; children?: MenuLink[] }
type MenuGroup = { title: string; links: MenuLink[] }

export function buildMenu(me: Me, currentProjectId?: string): MenuGroup[] {
  if (!me.active) return []
  const admin = (action: Parameters<typeof hasSystemCapability>[1]) => hasSystemCapability(me, action)
  const allows = (action: Parameters<typeof hasProjectCapability>[2]) =>
    !!currentProjectId && hasProjectCapability(me, currentProjectId, action)
  const projectPath = '/projects/' + currentProjectId
  // Card pages are personal: show them for an approver in any project, not only the selected one.
  const approver = hasAnyProjectRole(me, 'APPROVER')
  const deploy = allows('deployment.prepare') || allows('deployment.run_own')
  const deployment = { to: '/deployments', label: 'Triển khai', icon: Activity }
  const groups: MenuGroup[] = [
    { title: 'Chung', links: [{ to: '/dashboard', label: 'Tổng quan', icon: LayoutDashboard }] },
    { title: 'Quản trị', links: [
      ...(admin('admin.users') ? [{ to: '/admin/users', label: 'Người dùng', icon: Users }] : []),
      ...(admin('admin.projects') ? [{ to: '/admin/projects', label: 'Dự án & thành viên', icon: Folder }] : []),
      ...(admin('admin.cards') ? [{ to: '/admin/cards', label: 'Quản lý thẻ', icon: ShieldCheck }] : []),
      ...(admin('admin.quota') ? [{ to: '/admin/quota-grants', label: 'Cấp hạn mức', icon: ClipboardCheck }] : []),
      ...(admin('admin.environments') ? [{ to: '/admin/environments', label: 'Cấu hình triển khai', icon: Activity }] : []),
      ...(admin('admin.audit') ? [
        { to: '/admin/audit', label: 'Audit', icon: FileText },
        { to: '/admin/diagnostics', label: 'Chẩn đoán', icon: Activity },
      ] : []),
    ] },
    { title: 'Phát hành', links: [
      ...(allows('artifact.upload') ? [{ to: projectPath + '/artifacts', label: 'Kho APK', icon: Package }] : []),
      ...(allows('request.manage_own') ? [{ to: projectPath + '/requests', label: 'Yêu cầu phát hành', icon: FileText }] : []),
      ...(approver ? [{ to: '/approvals/inbox', label: 'Chờ duyệt', icon: ClipboardCheck }] : []),
      ...(deploy ? [deployment] : []),
    ] },
    { title: 'Thẻ cá nhân', links: approver ? [
      { to: '/my-card', label: 'Thẻ của tôi', icon: ShieldCheck, children: [
        { to: '/my-card/pin', label: 'Đổi PIN', icon: ShieldCheck },
        { to: '/my-receipts', label: 'Biên nhận', icon: Archive },
      ] },
      { to: '/my-quota', label: 'Hạn mức ký', icon: ClipboardCheck },
    ] : [] },
    { title: 'Tra cứu', links: [
      ...(allows('history.export') ? [{ to: projectPath + '/history', label: 'Lịch sử', icon: Archive }] : []),
      ...(!deploy && currentProjectId && canReadProject(me, currentProjectId)
        ? [{ ...deployment, label: admin('admin.mark_unknown') ? 'Giám sát triển khai' : 'Triển khai chỉ xem' }] : []),
    ] },
  ]
  return groups.filter(({ links }) => links.length > 0)
}
