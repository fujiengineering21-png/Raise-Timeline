import { useState, type MouseEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { Avatar } from '../../components/Avatar'
import { Icon } from '../../components/icons'
import { ImageViewer } from '../../components/ImageViewer'
import { useImageErrorRefresh } from '../../lib/imageRefresh'
import { userPath } from '../profile/userPath'
import { formatCount, formatFullTime, formatRelativeTime } from './format'
import { LikeButton } from './LikeButton'
import type { Post } from './postApi'
import { PostBody } from './PostBody'
import { PostMenu } from './PostMenu'
import { postPath } from './postPath'

interface PostCardProps {
  post: Post
  onEdit: (post: Post) => void
  onDelete: (post: Post) => void
  /** 投稿詳細（S-04）で大きく出す。本文を大きくし、日時をすべて本文の下に出す */
  detail?: boolean
  /**
   * 吹き出しを押したとき。渡すと、詳細へ移らずにこれを呼ぶ（詳細の画面で、入力欄へ移す）。
   * 渡さなければ、詳細のコメントの入力欄へのリンクとして移る
   */
  onCommentClick?: () => void
}

/** 押しても詳細へ移らない所（ボタン・リンク・メニュー） */
const OWN_ACTIONS = 'button, a, [role="menu"]'

/**
 * 投稿1件（画面設計 3.1 の投稿の部品・R-208）。
 * - 枠のどこを押しても、投稿詳細（S-04）へ移る。ボタン・リンク・メニューと、
 *   文字を選んでいるときは移らない（R-210）。キーボードでは、時間のリンクで移る
 * - 吹き出しは、詳細のコメントの入力欄へのリンク（R-502）
 * - 名前・アイコンは、その人のプロフィール（S-07）へのリンク（R-603）
 * - 自分の投稿だけ「…」メニュー（R-312）
 * - 画像を押すと、大きく出す（詳細へは移らない）。読めなければ住所を読み直す（15分で切れるため）
 */
export function PostCard({
  post,
  onEdit,
  onDelete,
  detail = false,
  onCommentClick,
}: PostCardProps) {
  const navigate = useNavigate()
  const refreshImages = useImageErrorRefresh()
  const [viewing, setViewing] = useState(false)
  const { author } = post
  const imageAlt = `${author.displayName}さんの投稿画像`

  const clickComment = (event: MouseEvent<HTMLAnchorElement>) => {
    // 新しいタブで開く（Ctrl・⌘ など）ときは、ふつうのリンクのままにする
    const newTab = event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0
    if (onCommentClick && !newTab) {
      // 同じ画面の住所を積み重ねない（「戻る」1回で前の画面へ戻れるように。レビュー L5）
      event.preventDefault()
      onCommentClick()
    }
  }

  const openDetail = (event: MouseEvent<HTMLElement>) => {
    const target = event.target as Element
    // 大きく出した画像（画面の上に重ねた枠）で押した分も、React ではここまで届く。
    // 枠はこの投稿の外にあるので、投稿の中を押したときだけ移る
    const outside = !event.currentTarget.contains(target)
    if (detail || outside || target.closest(OWN_ACTIONS) || window.getSelection()?.toString()) {
      return
    }
    void navigate(postPath(post.id))
  }

  return (
    <article
      className={`flex gap-3 border-b border-line px-4 py-3 ${detail ? '' : 'cursor-pointer hover:bg-[#fafafa]'}`}
      aria-label={`${author.displayName}さんの投稿`}
      onClick={openDetail}
    >
      {/* 名前のリンクと同じ先。キーボードと読み上げでは、名前のリンクだけを使う */}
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
          {!detail && (
            <>
              <span className="text-muted" aria-hidden="true">
                ·
              </span>
              <Link
                to={postPath(post.id)}
                className="text-muted no-underline hover:underline"
                aria-label={`${formatRelativeTime(post.createdAt)}（投稿の詳細を開く）`}
              >
                <time dateTime={post.createdAt} title={formatFullTime(post.createdAt)}>
                  {formatRelativeTime(post.createdAt)}
                </time>
              </Link>
            </>
          )}
          {post.editedAt && <span className="text-[13px] text-muted">· 編集済み</span>}
          {post.mine && <PostMenu onEdit={() => onEdit(post)} onDelete={() => onDelete(post)} />}
        </div>
        <div className={detail ? 'mt-2 text-[19px]' : ''}>
          <PostBody body={post.body} />
        </div>
        {post.imageUrl && (
          <button
            type="button"
            aria-label={`${imageAlt}を大きく表示`}
            className="mt-2.5 block max-w-full cursor-zoom-in rounded-2xl border-none bg-transparent p-0"
            onClick={() => setViewing(true)}
          >
            <img
              src={post.imageUrl}
              alt={imageAlt}
              loading="lazy"
              className="block max-h-[510px] max-w-full rounded-2xl border border-line object-cover"
              onError={refreshImages}
            />
          </button>
        )}
        {viewing && post.imageUrl && (
          <ImageViewer src={post.imageUrl} alt={imageAlt} onClose={() => setViewing(false)} />
        )}
        {detail && (
          <p className="mt-3 mb-0 text-muted">
            <time dateTime={post.createdAt}>{formatFullTime(post.createdAt)}</time>
          </p>
        )}
        <div
          className={`flex gap-8 sm:gap-12 ${detail ? 'mt-3 border-t border-line py-2' : 'mt-2'}`}
        >
          <Link
            to={`${postPath(post.id)}?focus=comment`}
            aria-label={`コメント ${post.commentCount}件`}
            onClick={clickComment}
            className="-ml-1.5 inline-flex items-center gap-1.5 rounded-full px-1.5 py-1 text-[13px] text-muted no-underline hover:bg-notice hover:text-primary"
          >
            <Icon name="comment" />
            <span aria-hidden="true">{formatCount(post.commentCount)}</span>
          </Link>
          <LikeButton post={post} />
        </div>
      </div>
    </article>
  )
}
