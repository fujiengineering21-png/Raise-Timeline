import { Link } from 'react-router'
import { Avatar } from '../../components/Avatar'
import { formatFullTime, formatRelativeTime } from '../posts/format'
import { PostBody } from '../posts/PostBody'
import { PostMenu } from '../posts/PostMenu'
import { userPath } from '../profile/userPath'
import type { Comment } from './commentApi'

interface CommentItemProps {
  comment: Comment
  onDelete: (comment: Comment) => void
}

/**
 * コメント1件（R-505）。アイコン・表示名・@ID・時間・本文。
 * 名前・アイコンは、その人のプロフィール（S-07）へのリンク（R-603）。
 * 自分のコメントだけ「…」メニュー（削除だけ。編集は作らない。R-509）
 */
export function CommentItem({ comment, onDelete }: CommentItemProps) {
  const { author } = comment
  return (
    <article
      className="flex gap-3 border-b border-line px-4 py-3"
      aria-label={`${author.displayName}さんのコメント`}
    >
      <Link to={userPath(author.handle)} tabIndex={-1} aria-hidden="true" className="self-start">
        <Avatar src={author.iconUrl} />
      </Link>
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-1 whitespace-nowrap">
          <Link
            to={userPath(author.handle)}
            className="truncate font-bold text-ink no-underline hover:underline"
          >
            {author.displayName}
          </Link>
          <span className="truncate text-muted">@{author.handle}</span>
          <span className="text-muted" aria-hidden="true">
            ·
          </span>
          <time
            className="text-muted"
            dateTime={comment.createdAt}
            title={formatFullTime(comment.createdAt)}
          >
            {formatRelativeTime(comment.createdAt)}
          </time>
          {comment.mine && <PostMenu onDelete={() => onDelete(comment)} />}
        </div>
        <PostBody body={comment.body} />
      </div>
    </article>
  )
}
