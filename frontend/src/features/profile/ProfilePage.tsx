import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router'
import { ApiError } from '../../api/client'
import { Avatar } from '../../components/Avatar'
import { BackHeader } from '../../components/BackHeader'
import { BUTTON_OUTLINE } from '../../components/buttonStyles'
import { ListMessage, Skeletons } from '../../components/ListStates'
import { useDocumentTitle } from '../../lib/useDocumentTitle'
import { PostBody } from '../posts/PostBody'
import { TimelineFeed } from '../timeline/TimelineFeed'
import { FollowButton } from './FollowButton'
import { useFollowWish } from './followMutation'
import type { Profile } from './profileApi'
import { formatJoined } from './profileText'
import { decreasePostCount, profileQueryOptions, userPostsQueryOptions } from './profileQuery'
import { EDIT_PROFILE_PATH, followListPath, FROM_PROFILE } from './userPath'
import { UserNotFoundView } from './UserNotFoundView'

interface CountLinkProps {
  to: string
  count: number
  label: string
}

/** 「12 フォロー中」「34 フォロワー」。押すと一覧（S-09）へ */
function CountLink({ to, count, label }: CountLinkProps) {
  return (
    <Link to={to} className="text-muted no-underline hover:underline">
      <strong className="text-ink">{count}</strong> {label}
    </Link>
  )
}

/** 名前・自己紹介・数（モックの profile.js の .profile） */
function ProfileHead({ profile }: { profile: Profile }) {
  const { user } = profile
  // 送る途中の分（最後に押した状態）を、フォロワーの数に足して出す（いいねの数と同じ）
  const wish = useFollowWish(user.handle)
  const following = wish ?? profile.isFollowing
  const moved = following === profile.isFollowing ? 0 : following ? 1 : -1
  const followerCount = Math.max(0, profile.followerCount + moved)

  return (
    <section className="border-b border-line p-4">
      <div className="flex items-end justify-between gap-3">
        <Avatar src={user.iconUrl} size="xl" />
        {profile.isMe ? (
          <Link
            to={EDIT_PROFILE_PATH}
            state={FROM_PROFILE}
            className={`${BUTTON_OUTLINE} no-underline`}
          >
            プロフィールを編集
          </Link>
        ) : (
          <FollowButton handle={user.handle} following={profile.isFollowing} />
        )}
      </div>
      <h2 className="mt-3 mb-0 text-xl [overflow-wrap:anywhere]">{user.displayName}</h2>
      <p className="m-0 text-muted">@{user.handle}</p>
      {user.bio && (
        <div className="mt-3">
          <PostBody body={user.bio} />
        </div>
      )}
      <p className="mt-3 mb-0 text-muted">{formatJoined(user.createdAt)}</p>
      <div className="mt-3 flex gap-5">
        <CountLink
          to={followListPath(user.handle, 'following')}
          count={profile.followingCount}
          label="フォロー中"
        />
        <CountLink
          to={followListPath(user.handle, 'followers')}
          count={followerCount}
          label="フォロワー"
        />
      </div>
    </section>
  )
}

/** その人の投稿の一覧（R-602）。いいね・編集・削除は、タイムラインと同じ部品で行う */
function UserPosts({ profile }: { profile: Profile }) {
  const queryClient = useQueryClient()
  const { handle } = profile.user
  const query = useInfiniteQuery(userPostsQueryOptions(handle))
  const emptyText = profile.isMe
    ? 'まだ投稿がありません。最初の投稿をしてみましょう'
    : 'まだ投稿がありません'
  return (
    <>
      <h2 className="m-0 border-b border-line px-4 py-3 text-[17px]">投稿</h2>
      <TimelineFeed
        query={query}
        empty={<ListMessage text={emptyText} />}
        onPostRemoved={() => decreasePostCount(queryClient, handle)}
      />
    </>
  )
}

interface ProfilePageProps {
  handle: string
}

/** S-07 プロフィール画面（機能定義書 06、画面設計 3.8） */
export function ProfilePage({ handle }: ProfilePageProps) {
  const query = useQuery(profileQueryOptions(handle))
  const profile = query.data
  useDocumentTitle(
    profile ? `${profile.user.displayName}（@${profile.user.handle}）` : `@${handle}`,
  )

  if (!profile) {
    const notFound = query.error instanceof ApiError && query.error.status === 404
    return (
      <>
        <BackHeader title="プロフィール" />
        {query.isPending ? (
          <Skeletons count={1} />
        ) : notFound ? (
          <UserNotFoundView />
        ) : (
          <ListMessage
            text="プロフィールを読み込めませんでした"
            onRetry={() => void query.refetch()}
          />
        )}
      </>
    )
  }

  return (
    <>
      <BackHeader title={profile.user.displayName} sub={`${profile.postCount}件の投稿`} />
      <ProfileHead profile={profile} />
      <UserPosts profile={profile} />
    </>
  )
}
