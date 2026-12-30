import type { KeyboardEvent, MouseEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { Avatar } from '../../components/Avatar'
import { FollowButton } from './FollowButton'
import type { FollowRow } from './profileApi'
import { userPath } from './userPath'

/** 押しても、行のプロフィールへ移らない所（ボタン・リンク） */
const OWN_ACTIONS = 'button, a'

interface UserRowProps {
  row: FollowRow
}

/**
 * 人の1行（モックの parts.js の userRow）。アイコン・表示名・@ID・自己紹介の1行目・ボタン。
 * フォローの一覧（S-09）と、ユーザー検索の結果（S-10）で使う。
 * 行のどこを押しても（Enter でも）、その人のプロフィールへ移る。
 * 自分の行にはボタンを出さない（R-703・R-806）
 */
export function UserRow({ row }: UserRowProps) {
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
