import { http, HttpResponse } from 'msw'
import type { Card, Me } from '@/types/phase-one'
import { accounts, cards } from './seed'
import { authenticated, failure, now, responseHeaders } from './http'

const legacyUser = accounts.find(({ username }) => username === 'multi1')?.id
const png = 'iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAAdklEQVR4nO3UMQ7AIAgFUAfv6FU8bHcv4eDQpa2C30YCJiR/5b9BMFy1iCY44MA7MaeYkwhwVz+zE+jbcWMOUO2goQ3w7YihDZz/BryBzNo4tA+zNGLsszsTEFxT5IynDAng7bwxBlbbGUMD+NdOGQ6YBPZuUQNGHc8hO2gmvAAAAABJRU5ErkJggg=='
const profileSyncedAt = now()

function supportedCard(request: Request, user: Me, card: Card | undefined, show: (card: Card) => Response | Promise<Response>) {
  if (!user.is_admin && card?.owner_id !== user.id) return failure(request, 403, 'FORBIDDEN', 'Không có quyền đọc thẻ.')
  if (!card) return failure(request, 404, 'NOT_FOUND', 'Chưa có thẻ.')
  if (card.owner_id === legacyUser) return failure(request, 409, 'CARD_UPGRADE_REQUIRED', 'Thẻ cần được nâng cấp.')
  return show(card)
}

function ownCard(request: Request, show: (card: Card, user: Me) => Response | Promise<Response>) {
  return authenticated(request, (user) => {
    const card = cards.find((item) => item.owner_id === user.id)
    if (!card) return failure(request, 404, 'NOT_FOUND', 'Tài khoản chưa có thẻ.')
    return supportedCard(request, user, card, (item) => show(item, user))
  })
}

function photo(request: Request) {
  const bytes = Uint8Array.from(atob(png), (value) => value.charCodeAt(0))
  return new HttpResponse(bytes.buffer, { headers: responseHeaders(request, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' }) })
}

export const extendedHandlers = [
  http.get('/api/me/profile', ({ request }) => ownCard(request, (card, user) =>
    HttpResponse.json({
      employee_code: 'RP-' + user.id.slice(-4), display_name: user.username, department: 'Phát hành',
      job_title: 'Người kiểm duyệt', email: user.username + '@example.invalid',
      card_id: card.id, profile_version: 3, synced_at: profileSyncedAt, card_status: card.status,
      photo_content_type: 'image/png', photo_sha256: 'b93679a49a870a1677cb11733f3422fafb9b0c833c35427ef796b14d7cdb1dd0',
    }, { headers: responseHeaders(request) }))),
  http.get('/api/me/profile/photo', ({ request }) => ownCard(request, () => photo(request))),
  http.get('/api/cards/:id/profile/photo', ({ request, params }) => authenticated(request, (user) =>
    supportedCard(request, user, cards.find(({ id }) => id === params.id), () => photo(request)))),
]
