import { http, HttpResponse } from 'msw'
import { z } from 'zod'
import type { GrantListPage } from '@/types/admin'
import type { Grant, Quota, Transaction } from '@/types/extended'
import type { Card, Me } from '@/types/phase-one'
import { authenticated, canRead, failure, invalidFields, mutation, now, readableJson, responseHeaders } from './http'
import { accounts, cards, requests } from './seed'

const legacy = accounts.find(({ username }) => username === 'multi1')?.id
const lastCreditOwner = accounts.find(({ username }) => username === 'appr2')?.id
const waitingOwner = accounts.find(({ username }) => username === 'admin_appr')?.id
const admin = accounts.find(({ username }) => username === 'admin')!
const demo = cards[0]
const quotas = new Map<string, Quota>(cards.map((card) => [card.id, {
  card_id: card.id, balance: card.id === demo.id ? '9007199254740997' : card.owner_id === lastCreditOwner ? '1' : '20', as_of: now() - 45,
  pending_transactions: card.owner_id === waitingOwner ? 1 : 0,
  sync_status: card.owner_id === waitingOwner ? 'PENDING_RECONCILIATION' : 'SYNCED',
}]))
const grants: Grant[] = [{
  id: '00000000-0000-4000-8000-000000001201', card_id: demo.id, owner_id: demo.owner_id,
  granted_by: admin.id, amount: '10', reason: 'Bổ sung lượt ký staging', claim_expires_at: now() + 86400,
  created_at: now(), accepted_at: null, status: 'PENDING_ACCEPTANCE', version: 1, operation_id: null,
}]
grants.push(
  { ...grants[0], id: '00000000-0000-4000-8000-000000001202', reason: 'Khoản cấp quá hạn',
    claim_expires_at: now() - 10, created_at: now() - 86400 },
  { ...grants[0], id: '00000000-0000-4000-8000-000000001203', reason: 'Khoản cấp đã hủy',
    status: 'CANCELLED', version: 2 },
)
const transactions: Transaction[] = []
const reason = z.string().trim().min(1).max(4096)
const grantInput = z.object({ amount: z.string().regex(/^[1-9][0-9]{0,19}$/), reason, claim_expires_at: z.number().int() })
const cancelInput = z.object({ reason, expected_version: z.number().int().positive() })

function transaction(card: Card, type: Transaction['type'], before: string, after: string, values: Partial<Transaction> = {}): Transaction {
  return {
    transaction_id: crypto.randomUUID(), type, card_id: card.id, owner_id: card.owner_id,
    granted_by: null, project_id: null, request_id: null, revision: null, decision: null,
    delta: (BigInt(after) - BigInt(before)).toString(), balance_before: before, balance_after: after,
    grant_id: null, operation_id: crypto.randomUUID(), key_version: card.key_version, sign_counter: card.last_sign_counter,
    created_at: now(), status: 'RECONCILED', descriptor_hash: 'ba'.repeat(32), signature_hex: '3006020101020101', ...values,
  }
}

for (let i = 0; i < 6; i++) {
  const after = (9007199254740997n + BigInt(i)).toString()
  transactions.push(transaction(demo, 'APPROVAL_SPENT', (BigInt(after) + 1n).toString(), after, {
    project_id: requests[0].project_id, request_id: requests[0].id, revision: 1, decision: 'RELEASE',
    sign_counter: (9007199254741005n - BigInt(i)).toString(), created_at: now() - 45 - i * 300,
  }))
}
const pendingCard = cards.find((card) => card.owner_id === waitingOwner)
if (pendingCard) transactions.push(transaction(pendingCard, 'APPROVAL_SPENT', '20', '19', {
  project_id: requests[0].project_id, request_id: requests[0].id, revision: 1, decision: 'RELEASE', status: 'PENDING_RECONCILIATION',
}))

function allowCard(request: Request, actor: Me, card: Card | undefined) {
  if (!card || (!actor.is_admin && card.owner_id !== actor.id)) return failure(request, 403, 'FORBIDDEN', 'Không có quyền đọc hạn mức.')
  if (card.owner_id === legacy) return failure(request, 409, 'CARD_UPGRADE_REQUIRED', 'Thẻ cần nâng cấp.')
  return null
}

function quotaRead(request: Request, actor: Me, id?: string) {
  const card = cards.find((item) => id ? item.id === id : item.owner_id === actor.id)
  if (!id && !card) return failure(request, 404, 'NOT_FOUND', 'Tài khoản chưa có thẻ.')
  return allowCard(request, actor, card) ?? HttpResponse.json(quotas.get(card!.id), { headers: responseHeaders(request) })
}

function page<T extends { id: string } | { transaction_id: string }>(request: Request, items: T[]) {
  const query = new URL(request.url).searchParams
  const limit = Number(query.get('limit') ?? 20)
  const cursor = query.get('cursor')
  const key = (entry: T) => 'id' in entry ? entry.id : entry.transaction_id
  const anchor = cursor ? items.findIndex((entry) => 'after:' + key(entry) === cursor) : -1
  if (!Number.isInteger(limit) || limit < 1 || limit > 100 || (cursor && anchor < 0)) {
    return failure(request, 422, 'VALIDATION_ERROR', 'Tham số phân trang không hợp lệ.')
  }
  const offset = anchor + 1
  const pageItems = items.slice(offset, offset + limit)
  return HttpResponse.json({ items: pageItems,
    next_cursor: offset + limit < items.length ? 'after:' + key(pageItems.at(-1)!) : null },
  { headers: responseHeaders(request) })
}

function expire(grant: Grant) {
  if (grant.status === 'PENDING_ACCEPTANCE' && grant.claim_expires_at <= now()) {
    grant.status = 'EXPIRED'
    grant.version += 1
  }
  return grant
}

function ledger(request: Request, items: Transaction[]) {
  const query = new URL(request.url).searchParams
  return items.filter((item) => (!query.get('type') || item.type === query.get('type'))
    && (!query.get('status') || item.status === query.get('status'))
    && (!query.get('card_id') || item.card_id === query.get('card_id'))
    && item.created_at >= Number(query.get('from') ?? 0)
    && item.created_at <= Number(query.get('to') ?? Infinity))
}

function grantError(request: Request, grant: Grant) {
  if (grant.status === 'EXPIRED') return failure(request, 409, 'GRANT_EXPIRED', 'Khoản cấp đã hết hạn.')
  if (grant.status === 'CANCELLED') return failure(request, 409, 'GRANT_CANCELLED', 'Khoản cấp đã bị hủy.')
  if (grant.status === 'ACCEPTED') return failure(request, 409, 'GRANT_ALREADY_ACCEPTED', 'Khoản cấp đã nhận.')
  if (grant.status !== 'PENDING_ACCEPTANCE') return failure(request, 409, 'QUOTA_RECONCILIATION_REQUIRED', 'Khoản cấp đang được xử lý.')
  return null
}

export const quotaHandlers = [
  http.get('/api/quota-grants', ({ request }) => authenticated(request, (user) => {
    if (!user.is_admin) return failure(request, 403, 'FORBIDDEN', 'Cần quyền Admin.')
    const params = new URL(request.url).searchParams
    const status = params.get('status')
    const cardId = params.get('card_id')
    const limit = Number(params.get('limit') ?? 50)
    const offset = Number(params.get('offset') ?? 0)
    if (!Number.isInteger(limit) || limit < 1 || limit > 100 || !Number.isInteger(offset) || offset < 0) {
      return failure(request, 422, 'VALIDATION_ERROR', 'Tham số phân trang không hợp lệ.')
    }
    const filtered = grants.map(expire).filter((item) => (!status || item.status === status) && (!cardId || item.card_id === cardId))
    const items = filtered.slice(offset, offset + limit).map((item) => {
      const owner = accounts.find((account) => account.id === item.owner_id)?.username ?? item.owner_id
      return { ...item, owner_username: owner, owner_display_name: owner,
        granted_by_username: accounts.find((account) => account.id === item.granted_by)?.username ?? item.granted_by }
    })
    return HttpResponse.json<GrantListPage>({ items, total: filtered.length, offset, limit }, { headers: responseHeaders(request) })
  })),
  http.get('/api/me/quota', ({ request }) => authenticated(request, (user) => quotaRead(request, user))),
  http.get('/api/cards/:id/quota', ({ request, params }) => authenticated(request, (user) => quotaRead(request, user, String(params.id)))),
  http.get('/api/me/quota-grants', ({ request }) => authenticated(request, (user) => {
    const status = new URL(request.url).searchParams.get('status')
    return HttpResponse.json(grants.filter((grant) => grant.owner_id === user.id).map(expire)
      .filter((grant) => !status || grant.status === status).map((grant) => ({
        ...grant, owner_username: user.username, owner_display_name: user.username,
        granted_by_username: accounts.find((account) => account.id === grant.granted_by)?.username ?? grant.granted_by,
      })), { headers: responseHeaders(request) })
  })),
  http.get('/api/me/quota-transactions', ({ request }) => authenticated(request, (user) =>
    page(request, ledger(request, transactions.filter((item) => item.owner_id === user.id))))),
  http.get('/api/cards/:id/quota-transactions', ({ request, params }) => authenticated(request, (user) => {
    const card = cards.find((item) => item.id === params.id)
    return allowCard(request, user, card) ?? page(request, ledger(request, transactions.filter((item) => item.card_id === card?.id)))
  })),
  http.get('/api/projects/:id/quota-transactions', ({ request, params }) => authenticated(request, (user) => {
    if (!canRead(user, String(params.id))) return failure(request, 403, 'FORBIDDEN', 'Không có quyền đọc dự án.')
    return page(request, ledger(request, transactions.filter((item) => item.project_id === params.id)).map(({
      transaction_id, type, card_id, owner_id, granted_by, project_id, request_id, revision, decision, delta,
      grant_id, operation_id, key_version, sign_counter, created_at, status, descriptor_hash, signature_hex,
    }) => ({ transaction_id, type, card_id, owner_id, granted_by, project_id, request_id, revision, decision, delta,
      grant_id, operation_id, key_version, sign_counter, created_at, status, descriptor_hash, signature_hex })))
  })),
  http.get('/api/cards/:id/quota-grants', ({ request, params }) => authenticated(request, (user) => {
    const card = cards.find((item) => item.id === params.id)
    const status = new URL(request.url).searchParams.get('status')
    return allowCard(request, user, card) ?? page(request,
      grants.filter((item) => item.card_id === card?.id).map(expire).filter((item) => !status || item.status === status))
  })),
  http.post('/api/cards/:id/quota-grants', ({ request, params }) => authenticated(request, (user) => {
    if (!user.is_admin) return failure(request, 403, 'FORBIDDEN', 'Cần quyền Admin.')
    const card = cards.find((item) => item.id === params.id)
    const blocked = allowCard(request, user, card)
    if (blocked || !card) return blocked!
    return mutation(request, user, '/cards/:id/quota-grants', (bytes) => {
      const result = grantInput.safeParse(readableJson(bytes))
      if (!result.success) return invalidFields(request, result.error)
      if (card.status !== 'ACTIVE') return failure(request, 409, 'INVALID_STATE', 'Thẻ đã bị thu hồi.')
      if (quotas.get(card.id)?.sync_status === 'PENDING_RECONCILIATION') return failure(request, 409, 'QUOTA_RECONCILIATION_REQUIRED', 'Hạn mức đang chờ đối soát.')
      if (result.data.claim_expires_at <= now()) return failure(request, 409, 'GRANT_EXPIRED', 'Hạn nhận phải trong tương lai.')
      const item: Grant = { ...result.data, id: crypto.randomUUID(), card_id: card.id, owner_id: card.owner_id,
        granted_by: user.id, created_at: now(), accepted_at: null, status: 'PENDING_ACCEPTANCE', version: 1, operation_id: null }
      grants.unshift(item)
      return HttpResponse.json(item, { status: 201, headers: responseHeaders(request) })
    })
  })),
  http.post('/api/quota-grants/:id/cancel', ({ request, params }) => authenticated(request, (user) => {
    if (!user.is_admin) return failure(request, 403, 'FORBIDDEN', 'Cần quyền Admin.')
    return mutation(request, user, '/quota-grants/:id/cancel', (bytes) => {
      const result = cancelInput.safeParse(readableJson(bytes))
      if (!result.success) return invalidFields(request, result.error)
      const item = grants.find((grant) => grant.id === params.id)
      if (!item) return failure(request, 404, 'NOT_FOUND', 'Khoản cấp không tồn tại.')
      const blocked = grantError(request, expire(item))
      if (blocked) return blocked
      if (item.version !== result.data.expected_version) return failure(request, 409, 'VERSION_CONFLICT', 'Phiên bản đã thay đổi.')
      Object.assign(item, { status: 'CANCELLED', version: item.version + 1 })
      return HttpResponse.json(item, { headers: responseHeaders(request) })
    })
  })),
]

export async function simulateGrant(request: Request, user: Me, id: string) {
  const grant = grants.find((item) => item.id === id)
  const card = cards.find((item) => item.id === grant?.card_id)
  if (!grant || !card || user.id !== card.owner_id) return failure(request, 403, 'FORBIDDEN', 'Cần đúng chủ thẻ.')
  const submission: unknown = await request.json().catch(() => null)
  if (submission && typeof submission === 'object' && 'card_id' in submission && submission.card_id !== card.id) {
    return failure(request, 403, 'FORBIDDEN', 'Khoản cấp thuộc thẻ khác.')
  }
  const blocked = grantError(request, expire(grant))
  if (blocked) return blocked
  if (card.status !== 'ACTIVE') return failure(request, 409, 'INVALID_STATE', 'Thẻ đã bị thu hồi.')
  const quota = quotas.get(card.id)!
  grant.status = 'CLAIMING'
  grant.operation_id = crypto.randomUUID()
  grant.version += 1
  setTimeout(() => {
    grant.version += 1
    if (card.status !== 'ACTIVE' || quota.sync_status === 'PENDING_RECONCILIATION') {
      grant.status = 'PENDING_RECONCILIATION'
      return
    }
    const after = (BigInt(quota.balance) + BigInt(grant.amount)).toString()
    transactions.unshift(transaction(card, 'GRANT_RECEIVED', quota.balance, after, {
      grant_id: grant.id, operation_id: grant.operation_id!, granted_by: grant.granted_by,
    }))
    Object.assign(quota, { balance: after, as_of: now() })
    Object.assign(grant, { status: 'ACCEPTED', accepted_at: now() })
  }, 1500)
  return new HttpResponse(null, { status: 202, headers: responseHeaders(request) })
}

export const mockCardBalance = (cardId: string) => quotas.get(cardId)?.balance

export function signQuotaError(request: Request, card: Card) {
  const quota = quotas.get(card.id)
  if (!quota || card.owner_id === legacy) return failure(request, 409, 'CARD_UPGRADE_REQUIRED', 'Thẻ cần nâng cấp.')
  if (quota.sync_status === 'PENDING_RECONCILIATION') return failure(request, 409, 'QUOTA_RECONCILIATION_REQUIRED', 'Hạn mức đang chờ đối soát.')
  return BigInt(quota.balance) < 1n ? failure(request, 409, 'QUOTA_INSUFFICIENT', 'Không đủ lượt ký.') : null
}

export function spendQuota(card: Card, request: typeof requests[number], counter: string) {
  const quota = quotas.get(card.id)
  if (!quota || BigInt(quota.balance) < 1n || quota.sync_status !== 'SYNCED') return false
  const after = (BigInt(quota.balance) - 1n).toString()
  transactions.unshift(transaction(card, 'APPROVAL_SPENT', quota.balance, after, {
    project_id: request.project_id, request_id: request.id, revision: request.revision, decision: request.action, sign_counter: counter,
  }))
  Object.assign(quota, { balance: after, as_of: now() })
  return true
}
