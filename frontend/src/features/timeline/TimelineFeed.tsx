import { useQueryClient, type UseInfiniteQueryResult } from '@tanstack/react-query'
import { useState } from 'react'
import { ApiError, isConnectionOrServerFailure } from '../../api/client'
import { BUTTON_OUTLINE } from '../../components/buttonStyles'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { Spinner } from '../../components/Spinner'
import { useToast } from '../../components/useToast'
import { EditPostModal } from '../posts/EditPostModal'
import { deletePost, type Post, type TimelineTab } from '../posts/postApi'
import { PostCard } from '../posts/PostCard'
import { LoadMoreTrigger } from './LoadMoreTrigger'
import { feedPosts, removePost, replacePost, type Feed } from './timelineQuery'

const DELETE_FAILED = '削除できませんでした。もう一度お試しください'

interface TimelineFeedProps {
  tab: TimelineTab
  query: UseInfiniteQueryResult<Feed>
}

/** 最初の読み込み中（灰色の形。画面設計 3.1） */
function Skeletons() {
  return (
    <div role="status" aria-label="読み込み中">
      {[0, 1, 2].map((index) => (
        <div key={index} className="mx-4 my-3 h-24 animate-pulse rounded-xl bg-line" />
      ))}
    </div>
  )
}

function ListMessage({ text, onRetry }: { text: string; onRetry?: () => void }) {
  return (
    <div className="px-4 py-8 text-center text-muted">
      <p className="mt-0 mb-3">{text}</p>
      {onRetry && (
        <button type="button" className={BUTTON_OUTLINE} onClick={onRetry}>
          もう一度読み込む
        </button>
      )}
    </div>
  )
}

/** 投稿が1件もないときの案内（02 の6章） */
function EmptyMessage({ tab }: { tab: TimelineTab }) {
  if (tab === 'all') {
    return <ListMessage text="まだ投稿がありません。最初の投稿をしてみましょう" />
  }
  return (
    <div className="px-4 py-8 text-center text-muted">
      <p className="mt-0 mb-3">フォローした人の投稿がここに出ます</p>
      {/* ユーザー検索（S-10）は、あとの回で作る。それまでは押せない見た目にする */}
      <span
        role="link"
        aria-disabled="true"
        title="ユーザーを探す（これから作ります）"
        className={`${BUTTON_OUTLINE} cursor-default opacity-50`}
      >
        ユーザーを探す
      </span>
    </div>
  )
}

/**
 * 投稿の一覧（R-204〜R-206・02 の6章）と、編集（S-05）・削除（S-06）。
 * 下から 300px 手前まで来たら、続きの20件を読む
 */
export function TimelineFeed({ tab, query }: TimelineFeedProps) {
  const queryClient = useQueryClient()
  const showToast = useToast()
  const [editing, setEditing] = useState<Post | null>(null)
  const [deleting, setDeleting] = useState<Post | null>(null)
  const { data, isPending, isError, hasNextPage, isFetchingNextPage, isFetchNextPageError } = query
  const posts = feedPosts(data)

  const loadMore = () => {
    if (hasNextPage && !isFetchingNextPage) {
      void query.fetchNextPage()
    }
  }

  const confirmDelete = (post: Post) => {
    setDeleting(null)
    deletePost(post.id).then(
      () => {
        void removePost(queryClient, post.id)
        showToast('投稿を削除しました')
      },
      (error: unknown) => {
        // もうない投稿は、サーバーの文を出して、一覧から外す（03 の6章）
        if (error instanceof ApiError && error.status === 404) {
          void removePost(queryClient, post.id)
          showToast(error.message)
          return
        }
        showToast(
          error instanceof ApiError && !isConnectionOrServerFailure(error)
            ? error.message
            : DELETE_FAILED,
        )
      },
    )
  }

  if (isPending) {
    return <Skeletons />
  }
  if (isError && !data) {
    return <ListMessage text="投稿を読み込めませんでした" onRetry={() => void query.refetch()} />
  }

  return (
    <>
      {posts.length === 0 && !hasNextPage ? (
        <EmptyMessage tab={tab} />
      ) : (
        posts.map((post) => (
          <PostCard key={post.id} post={post} onEdit={setEditing} onDelete={setDeleting} />
        ))
      )}
      {isFetchingNextPage && <Spinner />}
      {isFetchNextPageError && !isFetchingNextPage && (
        <ListMessage text="続きを読み込めませんでした" onRetry={() => void query.fetchNextPage()} />
      )}
      {!hasNextPage && posts.length > 0 && <ListMessage text="これ以上の投稿はありません" />}
      {hasNextPage && !isFetchingNextPage && !isFetchNextPageError && (
        <LoadMoreTrigger key={data.pages.length} onVisible={loadMore} />
      )}

      {editing && (
        <EditPostModal
          post={editing}
          onSaved={(post) => {
            // 閉じるのは、保存した投稿のモーダルだけ（あとで別の投稿の編集を開いていたら、閉じない）
            setEditing((current) => (current?.id === post.id ? null : current))
            // 保存の途中に別の人に替わっていたら、一覧を書き換えず、お知らせも出さない（点検 LOW-1）
            void replacePost(queryClient, post).then((replaced) => {
              if (replaced) {
                showToast('投稿を編集しました')
              }
            })
          }}
          onGone={(message) => {
            const goneId = editing.id
            setEditing((current) => (current?.id === goneId ? null : current))
            void removePost(queryClient, goneId)
            showToast(message)
          }}
          onClose={() => setEditing(null)}
        />
      )}
      {deleting && (
        <ConfirmDialog
          message="この投稿を削除しますか？元に戻せません"
          okLabel="削除する"
          danger
          onConfirm={() => confirmDelete(deleting)}
          onCancel={() => setDeleting(null)}
        />
      )}
    </>
  )
}
