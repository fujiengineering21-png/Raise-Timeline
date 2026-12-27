import { Avatar } from '../../components/Avatar'
import { Icon } from '../../components/icons'
import { formatCount, formatFullTime, formatRelativeTime } from './format'
import type { Post } from './postApi'
import { PostBody } from './PostBody'
import { PostMenu } from './PostMenu'

interface PostCardProps {
  post: Post
  onEdit: (post: Post) => void
  onDelete: (post: Post) => void
}

/** 数を出すだけの、押せないボタンの見た目（いいね・コメントの操作は、それぞれの回で作る） */
interface CountProps {
  icon: 'comment' | 'heart' | 'heartLine'
  label: string
  count: number
  /** 自分がいいねを押した（ハートの色を変える。R-208） */
  active?: boolean
}

function Count({ icon, label, count, active = false }: CountProps) {
  return (
    <span
      role="img"
      aria-label={`${label} ${count}件`}
      className={`-ml-1.5 inline-flex items-center gap-1.5 px-1.5 py-1 text-[13px] ${active ? 'text-[#f91880]' : 'text-muted'}`}
    >
      <Icon name={icon} />
      <span aria-hidden="true">{formatCount(count)}</span>
    </span>
  )
}

/**
 * 投稿1件（画面設計 3.1 の投稿の部品・R-208）。
 * - 名前・アイコン（S-07）と本文（S-04）は、その画面を作るまで押せない
 * - 自分の投稿だけ「…」メニュー（R-312）
 */
export function PostCard({ post, onEdit, onDelete }: PostCardProps) {
  const { author } = post
  return (
    <article
      className="flex gap-3 border-b border-line px-4 py-3"
      aria-label={`${author.displayName}さんの投稿`}
    >
      <Avatar src={author.iconUrl} />
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-1 whitespace-nowrap">
          <span className="truncate font-bold">{author.displayName}</span>
          <span className="truncate text-muted">@{author.handle}</span>
          <span className="text-muted" aria-hidden="true">
            ·
          </span>
          <time
            className="text-muted"
            dateTime={post.createdAt}
            title={formatFullTime(post.createdAt)}
          >
            {formatRelativeTime(post.createdAt)}
          </time>
          {post.editedAt && <span className="text-[13px] text-muted">· 編集済み</span>}
          {post.mine && <PostMenu onEdit={() => onEdit(post)} onDelete={() => onDelete(post)} />}
        </div>
        <PostBody body={post.body} />
        {post.imageUrl && (
          <img
            src={post.imageUrl}
            alt={`${author.displayName}さんの投稿画像`}
            loading="lazy"
            className="mt-2.5 block max-h-[510px] max-w-full rounded-2xl border border-line object-cover"
          />
        )}
        <div className="mt-2 flex gap-8 sm:gap-12">
          <Count icon="comment" label="コメント" count={post.commentCount} />
          <Count
            icon={post.likedByMe ? 'heart' : 'heartLine'}
            label="いいね"
            count={post.likeCount}
            active={post.likedByMe}
          />
        </div>
      </div>
    </article>
  )
}
