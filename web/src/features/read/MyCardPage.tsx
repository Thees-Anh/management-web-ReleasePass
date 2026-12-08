import { useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { extendedApi } from '@/api/endpoints/phase-six'
import { readApi } from '@/api/endpoints/phase-two'
import type { BridgeEvent } from '@/bridge/BridgeFrame'
import { CopyField, EmptyState, EpochTime, HashText, QueryView, ReadPage, StatusBadge } from '@/components/ReadUI'
import { CardServiceChip } from '@/components/ui/CardServiceChip'
import { InlineFeedback } from '@/components/ui/InlineFeedback'
import { Tabs } from '@/components/ui/Tabs'
import { PersonalCardFrame } from '@/features/cards/PersonalCardFrame'
import { ProfileConsentPage } from '@/features/cards/ProfileConsentPage'
import { ProfileDetails, ProfilePhoto } from '@/features/extended/ProfilePage'
import type { Profile } from '@/types/extended'
import type { Card, Me } from '@/types/phase-one'
import { MyReceiptsPage } from './MyReceiptsPage'

const paths = { overview: '/my-card', profile: '/my-card/profile', pin: '/my-card/pin', receipts: '/my-receipts' }

export function MyCardPage({ user }: { user: Me }) {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [search] = useSearchParams()
  const change = search.get('change')
  const tab = Object.entries(paths).find(([, path]) => path === pathname)?.[0] ?? 'overview'
  const cards = useQuery({ queryKey: ['cards'], queryFn: ({ signal }) => readApi.cards(signal) })
  const profile = useQuery({ queryKey: ['my-profile'], queryFn: ({ signal }) => extendedApi.profile(signal),
    enabled: cards.data?.some((card) => card.owner_id === user.id) === true })
  return <ReadPage title="Thẻ của tôi">
    <QueryView query={cards}>{(items) => {
      const owned = items.filter((card) => card.owner_id === user.id)
      const card = owned.find((card) => card.status === 'ACTIVE') ?? owned[0]
      return card ? <CardWorkspace key={card.id} card={card} user={user} tab={tab} change={change} profile={profile}
        onTab={(id) => navigate(paths[id as keyof typeof paths])}
        reload={() => cards.refetch().then((result) => result.isSuccess ? result.data.find((item) => item.id === card.id) : undefined)} />
        : tab === 'receipts' ? <MyReceiptsPage /> : <section className="panel"><EmptyState>Bạn chưa có thẻ.</EmptyState></section>
    }}</QueryView>
  </ReadPage>
}

function CardWorkspace({ card, user, tab, onTab, change, profile, reload }: {
  card: Card; user: Me; tab: string; onTab: (id: string) => void; change: string | null
  profile: UseQueryResult<Profile>; reload: () => Promise<Card | undefined>
}) {
  const client = useQueryClient()
  const [connect, setConnect] = useState(false)
  const [archiveOpen, setArchiveOpen] = useState(false)
  const [archivePending, setArchivePending] = useState(false)
  const [connection, setConnection] = useState<BridgeEvent>()
  const [pinChanged, setPinChanged] = useState(false)
  const [pendingPinSince, setPendingPinSince] = useState<number>()
  const ownsConnected = connection?.status === 'card_connected' && connection.card_id === card.id
    && connection.owner_user_id === user.id
  function openConnection() {
    setConnect(true)
    onTab('overview')
  }
  function checkPin(previous: number) {
    void reload().then((updated) => {
      if (updated && updated.pin_changed_at > previous) {
        setPinChanged(true)
        setPendingPinSince(undefined)
      }
    })
  }
  const profileView = profile.data
  return <>
    <section className="panel flex flex-wrap items-center gap-4">
      {profileView && <ProfilePhoto profile={profileView} />}
      <div className="grow">
        <h2 className="section-title">{profileView?.display_name ?? user.username}</h2>
        <StatusBadge status={card.status} />
      </div>
      <button type="button" className="read-button" onClick={openConnection}>Kết nối thẻ</button>
    </section>
    <Tabs label="Thẻ của tôi" value={tab} onChange={onTab} items={[
      { id: 'overview', label: 'Tổng quan', content: <div className="space-y-4">
        <section className="panel space-y-3">
          <h2 className="section-title">Kết nối</h2>
          <CardServiceChip backend="online" bridge={connection?.status === 'offline' ? 'offline' : connection ? 'online' : 'unknown'}
            reader={connection?.status === 'card_connected' ? 'online' : 'unknown'} />
          <dl className="grid gap-3 sm:grid-cols-3">
            <div><dt>Đầu đọc</dt><dd>{connection?.reader_name ?? 'Chưa xác định'}</dd></div>
            <div><dt>Ảnh Oracle đang chọn</dt><dd>{connection?.image_name ?? 'Chưa xác định'}</dd></div>
            <div><dt>Chủ thẻ sau khi đọc</dt><dd>{ownsConnected ? profileView?.display_name ?? user.username
              : connection?.status === 'card_connected' ? 'Thẻ không khớp tài khoản' : 'Chưa đọc'}</dd></div>
          </dl>
          {connect && tab === 'overview' && <PersonalCardFrame autoOpen flow="connect" id={card.id} label="Mở dịch vụ thẻ"
            onStatus={(event) => {
              setConnection(event)
              if (event.status === 'card_connected' && event.card_id === card.id && event.owner_user_id === user.id) setPinChanged(false)
            }} reconcile={() => void reload()} />}
        </section>
        <section className="panel space-y-3">
          <h2 className="section-title">Thông tin cần dùng</h2>
          <StatusBadge status={card.status} />
          <p>Lượt nhập PIN còn lại: {ownsConnected ? connection?.pin_retries_remaining ?? 'Chưa xác định' : 'Chưa xác định'}</p>
          <Expiry label="Khóa ký" status={card.key_status} expires={card.key_expires_at} />
          <Expiry label="PIN" status={card.pin_status} expires={card.pin_expires_at} />
          <details className="space-y-2"><summary className="cursor-pointer font-semibold">Thông tin kỹ thuật</summary>
            <p className="break-all">Card ID: {card.id}<CopyField value={card.id} label="Card ID" /></p>
            <p>Phiên bản khóa: {card.key_version}</p>
            <p>Fingerprint của khóa công khai</p><HashText hash={card.fingerprint} label="fingerprint" />
          </details>
        </section>
        <section className="panel space-y-3">
          <h2 className="section-title">Liên kết nghiệp vụ</h2>
          <div className="flex flex-wrap gap-4">
            <Link className="read-link" to="/my-quota">Xem hạn mức ký</Link>
            <Link className="read-link" to={paths.pin}>Đổi PIN</Link>
            <Link className="read-link" to={paths.receipts}>Xem biên nhận</Link>
          </div>
        </section>
      </div> },
      { id: 'profile', label: 'Hồ sơ', content: tab === 'profile' && <>
        <QueryView query={profile}>{(item) => <ProfileDetails profile={item} />}</QueryView>
        {change && <ProfileConsentPage key={change} id={change} ownerId={user.id} />}
      </> },
      { id: 'pin', label: 'PIN & bảo mật', content: tab === 'pin' && <section className="panel space-y-3">
        <h2 className="section-title">Đổi PIN</h2>
        <p>PIN mới gồm đúng 6 chữ số.</p>
        {card.status === 'ACTIVE' && !pinChanged && pendingPinSince === undefined &&
          <PersonalCardFrame flow="change-pin" id={card.id} label="Đổi PIN" reconcile={() => {
            setPendingPinSince(card.pin_changed_at)
            setConnection(undefined)
            setConnect(false)
            checkPin(card.pin_changed_at)
          }} />}
        {pendingPinSince !== undefined && <>
          <InlineFeedback state="warning">Đang chờ backend xác nhận kết quả đổi PIN.</InlineFeedback>
          <button type="button" className="read-button" onClick={() => checkPin(pendingPinSince)}>Kiểm tra trạng thái PIN</button>
        </>}
        {pinChanged && <><InlineFeedback state="success">Đã đổi PIN. Phiên thẻ đã kết thúc.</InlineFeedback>
          <button type="button" className="read-button" onClick={openConnection}>Kết nối lại bằng PIN mới</button></>}
      </section> },
      { id: 'receipts', label: 'Biên nhận', content: tab === 'receipts' &&
        <>
          <MyReceiptsPage stored={ownsConnected ? connection?.receipt_count : undefined} pending={archivePending} />
          {!archiveOpen && <button type="button" className="read-button" onClick={() => setArchiveOpen(true)}>Mở dịch vụ lưu trữ biên nhận</button>}
          {archiveOpen && <PersonalCardFrame flow="connect" id={card.id} autoOpen label="Mở dịch vụ lưu trữ biên nhận"
            onStatus={(event) => {
              if (event.status === 'cancelled') setArchiveOpen(false)
              if (event.status === 'card_connected') setConnection(event)
            }} reconcile={(event) => {
              setArchivePending(true)
              void client.invalidateQueries({ queryKey: ['my-receipts'] }, { throwOnError: true }).then(() => {
                if (event.status === 'completed' && event.card_id === card.id && event.owner_user_id === user.id) {
                  setConnection((previous) => previous && { ...previous, receipt_count: event.receipt_count })
                  setArchivePending(false)
                }
              }, () => undefined)
            }} />}
        </> },
    ]} />
  </>
}

function Expiry({ label, status, expires }: { label: string; status: Card['pin_status']; expires: number }) {
  return <p>{label} · <EpochTime seconds={expires} /> · <StatusBadge status={status} />{status === 'EXPIRING' && ' · Sắp hết hạn'}</p>
}
