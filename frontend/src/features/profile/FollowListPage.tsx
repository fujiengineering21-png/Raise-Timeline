import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import type { KeyboardEvent, MouseEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { ApiError } from '../../api/client'
import { Avatar } from '../../components/Avatar'
import { BackHeader } from '../../components/BackHeader'
import { ListMessage, Skeletons } from '../../components/ListStates'
import { SearchUsersPlaceholder } from '../../components/SearchUsersPlaceholder'
import { Spinner } from '../../components/Spinner'
import { useDocumentTitle } from '../../lib/useDocumentTitle'
import { LoadMoreTrigger } from '../timeline/LoadMoreTrigger'
import { FollowButton } from './FollowButton'
import type { FollowKind, FollowRow } from './profileApi'
import { feedRows, followListQueryOptions, profileQueryOptions } from './profileQuery'
import { followListPath, userPath } from './userPath'
import { UserNotFoundView } from './UserNotFoundView'

const TABS: { kind: FollowKind; label: string }[] = [
  { kind: 'following', label: 'フォロー中' },
  { kind: 'followers', label: 'フォロワー' },
]

/** 押しても、行のプロフィールへ移らない所（ボタン・リンク） */
const OWN_ACTIONS = 'button, a'

/**
 * 一覧の1行（モックの parts.js の userRow）。アイコン・表示名・@ID・自己紹介の1行目・ボタン。
 * 行のどこを押しても（Enter でも）、その人のプロフィールへ移る。自分の行にはボタンを出さない（R-703）
 */
function UserRow({ row }: { row: FollowRow }) {
  const navigate = useNavigate()
  const { user } = row
  const firstLine = user.bio.split('\n')[0]
  const open = () => void navigate(userPath(user.handle))

  const clickRow = (event: MouseEvent<HTMLElement>) => {
    const target = event.target as Element
    if (target.closest(OWN_ACTIONS) || window.getSelection()?.toString()) {
      return
    }
    open()
  }

  const keyRow = (event: KeyboardEvent<HTMLElement>) => {
    // 行の中のボタン・リンクで押した Enter は、その部品に任せる
    if (event.key === 'Enter' && event.target === event.currentTarget) {
      open()
    }
  }

  return (
    <article
      tabIndex={0}
      aria-label={`${user.displayName}（@${user.handle}）`}
      className="flex cursor-pointer items-center gap-3 border-b border-line px-4 py-3 hover:bg-[#fafafa]"
      onClick={clickRow}
      onKeyDown={keyRow}
    >
      <Link to={userPath(user.handle)} tabIndex={-1} aria-hidden="true">
        <Avatar src={user.iconUrl} />
      </Link>
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-1 whitespace-nowrap">
          <Link
            to={userPath(user.handle)}
            className="truncate font-bold text-ink no-underline hover:underline"
          >
            {user.displayName}
          </Link>
          <span className="truncate text-muted">@{user.handle}</span>
        </div>
        {firstLine && <p className="m-0 truncate text-[15px]">{firstLine}</p>}
      </div>
      {!row.isMe && <FollowButton handle={user.handle} following={row.isFollowing} />}
    </article>
  )
}

/** 一覧が空のとき（07 の6章） */
function EmptyRows({ kind }: { kind: FollowKind }) {
  if (kind === 'followers') {
    return <ListMessage text="まだフォロワーはいません" />
  }
  return (
    <div className="px-4 py-8 text-center text-muted">
      <p className="mt-0 mb-3">まだだれもフォローしていません</p>
      <SearchUsersPlaceholder />
    </div>
  )
}

/** 行の一覧。20人ずつ、下まで来たら続きを読む。終わりに文は出さない（2026-12-29 に決めた） */
function Rows({ handle, kind }: { handle: string; kind: FollowKind }) {
  const query = useInfiniteQuery(followListQueryOptions(handle, kind))
  const { data, isPending, isError, hasNextPage, isFetchingNextPage, isFetchNextPageError } = query
  const rows = feedRows(data)

  const loadMore = () => {
    if (hasNextPage && !isFetchingNextPage) {
      void query.fetchNextPage()
    }
  }

  if (isPending) {
    return <Skeletons />
  }
  if (isError && !data) {
    return <ListMessage text="一覧を読み込めませんでした" onRetry={() => void query.refetch()} />
  }
  return (
    <>
      {rows.length === 0 && !hasNextPage ? (
        <EmptyRows kind={kind} />
      ) : (
        rows.map((row) => <UserRow key={row.user.id} row={row} />)
      )}
      {isFetchingNextPage && <Spinner />}
      {isFetchNextPageError && !isFetchingNextPage && (
        <ListMessage text="続きを読み込めませんでした" onRetry={() => void query.fetchNextPage()} />
      )}
      {hasNextPage && !isFetchingNextPage && !isFetchNextPageError && (
        <LoadMoreTrigger key={data.pages.length} onVisible={loadMore} />
      )}
    </>
  )
}

/** 「フォロー中」「フォロワー」のタブ。押すと住所が替わる */
function Tabs({ handle, kind }: { handle: string; kind: FollowKind }) {
  return (
    <nav aria-label="一覧の種類" className="flex">
      {TABS.map((tab) => (
        <Link
          key={tab.kind}
          to={followListPath(handle, tab.kind)}
          replace
          aria-current={tab.kind === kind ? 'page' : undefined}
          className={`relative flex-1 px-2 py-3.5 text-center no-underline hover:bg-hover ${
            tab.kind === kind
              ? 'font-extrabold text-ink after:absolute after:bottom-0 after:left-1/2 after:h-1 after:w-14 after:-translate-x-1/2 after:rounded-sm after:bg-primary'
              : 'font-semibold text-muted'
          }`}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  )
}

interface FollowListPageProps {
  handle: string
  kind: FollowKind
}

/** S-09 フォロー・フォロワー一覧画面（機能定義書 07 の R-709、画面設計 3.10） */
export function FollowListPage({ handle, kind }: FollowListPageProps) {
  useDocumentTitle(kind === 'following' ? 'フォロー中' : 'フォロワー')
  // 名前を上に出すため、その人のプロフィールも読む（いない人なら、いないと知らせる）
  const profile = useQuery(profileQueryOptions(handle))
  const notFound = profile.error instanceof ApiError && profile.error.status === 404

  if (notFound) {
    return (
      <>
        <BackHeader title={`@${handle}`} />
        <UserNotFoundView />
      </>
    )
  }
  const user = profile.data?.user
  return (
    <>
      <BackHeader title={user ? user.displayName : `@${handle}`} sub={user && `@${user.handle}`}>
        <Tabs handle={handle} kind={kind} />
      </BackHeader>
      <Rows key={kind} handle={handle} kind={kind} />
    </>
  )
}
