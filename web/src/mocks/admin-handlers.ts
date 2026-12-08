import { http, HttpResponse } from 'msw'
import { z } from 'zod'
import type { ApkPolicy, AuditEvent, CardKey, Runner, User } from '@/types/admin'
import type { Card, Device, Environment, Me, Project } from '@/types/phase-one'
import { authenticated, digest, failure, invalidField, invalidFields, mutation, now, projectResponse, readableJson, responseHeaders, sessions } from './http'
import { accounts, cards, devices, environments, jobs, mockArtifacts, projects, refreshAccess } from './seed'

const text = z.string().trim().min(1, 'Trường này bắt buộc.')
const nameInput = z.object({ name: text })
const roleInput = z.enum(['DEVELOPER', 'APPROVER'])
const cardDays = z.number().int().min(1).max(365)
const passwordDigests = new Map<string, { salt: string; hash: string }>()
const runners: Runner[] = devices.flatMap((device, index) => device.runner_id ? [{
  id: device.runner_id, name: `Runner staging ${index + 1}`, active: true, version: 1, created_at: now(), last_seen_at: null,
}] : [])
const apk = mockArtifacts[0].artifact
export const apkPolicies = new Map<string, ApkPolicy>(projects.map((project) => [project.id, {
  package_name: apk.package_name, certificate_sha256: apk.certificate_sha256, version: 1,
}]))
const publicKey = '046b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296'
  + '4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5'
const cardKeys: CardKey[] = cards.map((card) => ({
  card_id: card.id, key_version: card.key_version, public_key_hex: publicKey, fingerprint: card.fingerprint,
  valid_from: card.key_expires_at - card.key_validity_days * 86400, expires_at: card.key_expires_at,
}))
const audit: AuditEvent[] = [{
  id: '1', actor: 'admin', action: 'mock.seed', entity_type: 'project', entity_id: projects[0].id,
  project_id: projects[0].id, correlation_id: 'mock-seed', created_at: now(), payload: { name: projects[0].name },
}]

function credentialDigest(salt: string, value: string) {
  return digest(new TextEncoder().encode(salt + value).buffer as ArrayBuffer)
}

export async function storePassword(id: string, value: string) {
  const salt = crypto.randomUUID()
  const hash = await credentialDigest(salt, value)
  passwordDigests.set(id, { salt, hash })
}

export async function checkPassword(id: string, value: string, seedPassword: string) {
  const entry = passwordDigests.get(id)
  return entry ? (await credentialDigest(entry.salt, value)) === entry.hash : value === seedPassword
}

export function recordAudit(request: Request, actor: Me, action: string, entity: string, id: string, projectId: string | null, payload: Record<string, unknown>) {
  const headers = responseHeaders(request)
  audit.unshift({
    id: String(audit.length + 1), actor: actor.username, action, entity_type: entity, entity_id: id, project_id: projectId,
    created_at: now(), correlation_id: headers.get('X-Correlation-ID')!, payload,
  })
  return headers
}

function viewUser({ id, username, active, is_admin }: Me): User {
  return { id, username, active, is_admin }
}

function admin(request: Request, action: (user: Me) => Response | Promise<Response>) {
  return authenticated(request, (user) => user.is_admin
    ? action(user) : failure(request, 403, 'FORBIDDEN', 'Cần quyền quản trị.'))
}

function missing(request: Request) {
  return failure(request, 404, 'NOT_FOUND', 'Không tìm thấy dữ liệu.')
}

function write<S extends z.ZodType>(request: Request, schema: S, apply: (data: z.output<S>, user: Me) => Response | Promise<Response>, route?: string) {
  return admin(request, async (user) => {
    async function applyBody(body: unknown) {
      const parsed = schema.safeParse(body)
      return parsed.success ? apply(parsed.data, user) : invalidFields(request, parsed.error)
    }
    return route ? mutation(request, user, route, (bytes) => applyBody(readableJson(bytes)))
      : applyBody(await request.json().catch(() => null))
  })
}

function membership(request: Request, actor: Me, projectId: string, userId: string, role: z.infer<typeof roleInput>, remove: boolean) {
  const project = projects.find((item) => item.id === projectId)
  const user = accounts.find((item) => item.id === userId)
  if (!project || !user) return missing(request)
  const current = user.memberships.findIndex((item) => item.project_id === projectId && item.role === role)
  if (remove ? current < 0 : current >= 0) return failure(request, 409, 'INVALID_STATE', 'Vai trò đã thay đổi.')
  if (remove) user.memberships.splice(current, 1)
  else user.memberships.push({ project_id: projectId, project_name: project.name, role })
  refreshAccess(user)
  const headers = recordAudit(request, actor, remove ? 'membership.remove' : 'membership.assign', 'user', userId, projectId, { role })
  if (remove) return new HttpResponse(null, { status: 204, headers })
  return HttpResponse.json({ id: user.id, username: user.username, display_name: null,
    roles: user.memberships.filter((item) => item.project_id === projectId).map((item) => item.role) }, { headers })
}

function cardRead(request: Request, id: string, read: (card: Card) => Card | CardKey[]) {
  return authenticated(request, (actor) => {
    const card = cards.find((item) => item.id === id)
    if (!actor.is_admin && card?.owner_id !== actor.id) return failure(request, 403, 'FORBIDDEN', 'Không có quyền đọc thẻ.')
    if (!card) return missing(request)
    return HttpResponse.json(read(card), { headers: responseHeaders(request) })
  })
}

const policies = ['rotation', 'pin'] as const
export const adminHandlers = [
  http.get('/api/users', ({ request }) => admin(request, () => {
    const params = new URL(request.url).searchParams
    const query = params.get('query')?.toLowerCase() ?? ''
    const active = params.get('active')
    const offset = Number(params.get('offset') ?? 0)
    const limit = Number(params.get('limit') ?? accounts.length)
    if (!Number.isInteger(offset) || offset < 0) return invalidField(request, 'offset', 'Vị trí không hợp lệ.')
    if (params.has('limit') && (!Number.isInteger(limit) || limit < 1 || limit > 100)) {
      return invalidField(request, 'limit', 'Giới hạn từ 1 đến 100.')
    }
    const items = accounts.filter((account) => account.username.toLowerCase().includes(query)
      && (active === null || String(account.active) === active)).sort((a, b) => a.username.localeCompare(b.username))
    return HttpResponse.json(items.slice(offset, offset + limit).map(viewUser), { headers: responseHeaders(request) })
  })),
  http.get('/api/users/:id', ({ request, params }) => admin(request, () => {
    const account = accounts.find((item) => item.id === params.id)
    if (!account) return missing(request)
    return HttpResponse.json({ ...viewUser(account), memberships: account.memberships,
      has_active_card: cards.some((card) => card.owner_id === account.id && card.status === 'ACTIVE') },
    { headers: responseHeaders(request) })
  })),
  http.post('/api/users', ({ request }) => write(request, z.object({ username: text, password: z.string().min(1) }).strict(),
    async ({ username, password }, actor) => {
      const salt = crypto.randomUUID()
      const hash = await credentialDigest(salt, password)
      if (accounts.some((item) => item.username === username)) {
        return failure(request, 409, 'INVALID_STATE', 'Tên đăng nhập đã tồn tại.')
      }
      const user: Me = { id: crypto.randomUUID(), username, active: true, is_admin: false, memberships: [], projects: [], system_capabilities: [] }
      accounts.push(user)
      passwordDigests.set(user.id, { salt, hash })
      return HttpResponse.json(viewUser(user), { status: 201, headers: recordAudit(request, actor, 'user.create', 'user', user.id, null, { username }) })
    })),
  http.post('/api/users/:id/state', ({ request, params }) => write(request, z.object({ active: z.boolean() }), ({ active }, actor) => {
    const target = accounts.find((item) => item.id === params.id)
    if (!target) return missing(request)
    if (!active && target.id === actor.id) return failure(request, 409, 'INVALID_STATE', 'Không thể tự vô hiệu hóa.')
    target.active = active
    if (!active) for (const [token, session] of sessions) {
      if (session.user.id === target.id) sessions.delete(token)
    }
    return HttpResponse.json(viewUser(target), { headers: recordAudit(request, actor, 'user.state', 'user', target.id, null, { active }) })
  })),
  http.post('/api/projects', ({ request }) => write(request, nameInput, ({ name }, actor) => {
    const project: Project = { id: crypto.randomUUID(), name }
    projects.push(project)
    return HttpResponse.json(project, { status: 201, headers: recordAudit(request, actor, 'project.create', 'project', project.id, project.id, { name }) })
  })),
  http.post('/api/projects/:id/members', ({ request, params }) => write(request, z.object({ user_id: z.uuid(), role: roleInput }),
    ({ user_id, role }, actor) => membership(request, actor, String(params.id), user_id, role, false))),
  http.delete('/api/projects/:id/members/:userId/:role', ({ request, params }) => admin(request, (actor) => {
    const role = roleInput.safeParse(params.role)
    return role.success ? membership(request, actor, String(params.id), String(params.userId), role.data, true)
      : invalidFields(request, role.error)
  })),
  http.get('/api/projects/:id/apk-policy', ({ request, params }) => projectResponse(request, String(params.id), () => apkPolicies.get(String(params.id)))),
  http.put('/api/projects/:id/apk-policy', ({ request, params }) => write(request, z.object({
    package_name: text, certificate_sha256: z.string().regex(/^[a-f0-9]{64}$/i), expected_version: z.number().int().positive().optional(),
  }), ({ package_name, certificate_sha256, expected_version }, actor) => {
    const id = String(params.id)
    if (!projects.some((item) => item.id === id)) return missing(request)
    const current = apkPolicies.get(id)
    if (current?.version !== expected_version) return failure(request, 409, 'VERSION_CONFLICT', 'Chính sách đã thay đổi.')
    const policy: ApkPolicy = { package_name, certificate_sha256: certificate_sha256.toLowerCase(), version: (current?.version ?? 0) + 1 }
    apkPolicies.set(id, policy)
    return HttpResponse.json(policy, { headers: recordAudit(request, actor, 'apk-policy.save', 'project', id, id, { ...policy }) })
  })),
  http.post('/api/projects/:id/environments', ({ request, params }) => write(request, nameInput, ({ name }, actor) => {
    const id = String(params.id)
    if (!projects.some((item) => item.id === id)) return missing(request)
    const value: Environment = { id: crypto.randomUUID(), project_id: id, name }
    environments.push(value)
    return HttpResponse.json(value, { status: 201, headers: recordAudit(request, actor, 'environment.create', 'environment', value.id, id, { name }) })
  }, '/projects/:id/environments')),
  http.post('/api/environments/:id/devices', ({ request, params }) => write(request, z.object({
    name: text, serial: z.string().regex(/^emulator-[0-9]+$/, 'Serial phải có dạng emulator-N.'),
  }), ({ name, serial }, actor) => {
    const env = environments.find((item) => item.id === params.id)
    if (!env) return missing(request)
    const device: Device = { id: crypto.randomUUID(), environment_id: env.id, name, serial, runner_id: null }
    devices.push(device)
    return HttpResponse.json(device, { status: 201, headers: recordAudit(request, actor, 'device.create', 'device', device.id, env.project_id, { name, serial }) })
  }, '/environments/:id/devices')),
  http.get('/api/runners', ({ request }) => admin(request, () =>
    HttpResponse.json(runners, { headers: responseHeaders(request) }))),
  http.post('/api/runners', ({ request }) => write(request, nameInput, ({ name }, actor) => {
    const runner: Runner = { id: crypto.randomUUID(), name, active: true, version: 1, created_at: now(), last_seen_at: null }
    runners.push(runner)
    const token = 'mock_' + crypto.randomUUID().replaceAll('-', '') + crypto.randomUUID().replaceAll('-', '')
    const headers = recordAudit(request, actor, 'runner.create', 'runner', runner.id, null, { name })
    headers.set('Cache-Control', 'no-store')
    return HttpResponse.json({ ...runner, token }, { status: 201, headers })
  }, '/runners')),
  http.post('/api/devices/:id/runner', ({ request, params }) => write(request, z.object({ runner_id: z.uuid() }), ({ runner_id }, actor) => {
    const device = devices.find((item) => item.id === params.id)
    const env = environments.find((item) => item.id === device?.environment_id)
    if (!device || !env) return missing(request)
    if (!runners.some((item) => item.id === runner_id && item.active)) return invalidField(request, 'runner_id', 'Runner không hoạt động.')
    if (jobs.some((item) => item.device_id === device.id && ['PREPARED', 'STARTED', 'UNKNOWN'].includes(item.status))) {
      return failure(request, 409, 'DEVICE_BUSY', 'Thiết bị đang bị giữ bởi lượt triển khai.')
    }
    device.runner_id = runner_id
    return HttpResponse.json(device, { headers: recordAudit(request, actor, 'device.bind-runner', 'device', device.id, env.project_id, { runner_id }) })
  })),
  http.get('/api/cards/:id/keys', ({ request, params }) => cardRead(request, String(params.id), (card) =>
    cardKeys.filter((item) => item.card_id === card.id))),
  http.post('/api/cards/:id/revoke', ({ request, params }) => write(request, z.object({ reason: text }), ({ reason }, actor) => {
    const card = cards.find((item) => item.id === params.id)
    if (!card) return missing(request)
    if (card.status !== 'ACTIVE') return failure(request, 409, 'INVALID_STATE', 'Thẻ đã bị thu hồi.')
    Object.assign(card, { status: 'REVOKED', revoked_at: now(), revoked_reason: reason, revocation_synced_to_card_at: null })
    return HttpResponse.json(card, { headers: recordAudit(request, actor, 'card.revoke', 'card', card.id, null, { reason }) })
  })),
  ...policies.map((kind) => {
    const field = kind === 'rotation' ? 'key_validity_days' : 'pin_validity_days'
    return http.post(`/api/cards/:id/${kind}-policy`, ({ request, params }) => write(request, z.object({ [field]: cardDays }),
      (data, actor) => {
        const card = cards.find((item) => item.id === params.id)
        if (!card) return missing(request)
        card[field] = data[field]
        return HttpResponse.json(card, { headers: recordAudit(request, actor, 'card.' + kind + '-policy', 'card', card.id, null, { [field]: data[field] }) })
      }))
  }),
  http.get('/api/audit-events', ({ request }) => admin(request, () => {
    const limit = Number(new URL(request.url).searchParams.get('limit') ?? 100)
    if (!Number.isInteger(limit) || limit < 1 || limit > 500) return invalidField(request, 'limit', 'Chọn từ 1 đến 500 sự kiện.')
    return HttpResponse.json(audit.slice(0, limit), { headers: responseHeaders(request) })
  })),
  // Registered after the literal warning routes in the browser handler list.
]

export const cardDetailHandler = http.get('/api/cards/:id', ({ request, params }) =>
  cardRead(request, String(params.id), (card) => card))
