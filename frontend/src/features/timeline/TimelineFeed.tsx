import { useQueryClient, type UseInfiniteQueryResult } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { ApiError, getCurrentUserId, isConnectionOrServerFailure } from '../../api/client'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { ListMessage, Skeletons } from '../../components/ListStates'
import { SearchUsersPlaceholder } from '../../components/SearchUsersPlaceholder'
import { Spinner } from '../../components/Spinner'
import { useToast } from '../../components/useToast'
import { EditPostModal } from '../posts/EditPostModal'
import { deletePost, type Post, type TimelineTab } from '../posts/postApi'
import { PostCard } from '../posts/PostCard'
import { LoadMoreTrigger } from './LoadMoreTrigger'
import { feedPosts, removePost, replacePost, type Feed } from './timelineQuery'

const DELETE_FAILED = '削除できませんでした。もう一度お試しください'

interface TimelineFeedProps {
  query: UseInfiniteQueryResult<Feed>
  /** 投稿が1件もないときに出す案内 */
  empty: ReactNode
  /** 投稿を一覧から外したとき（消した・もうなかった）。プロフィールの「N件の投稿」を減らす */
  onPostRemoved?: (post: Post) => void
}

/** タイムラインで、投稿が1件もないときの案内（02 の6章） */
export function TimelineEmpty({ tab }: { tab: TimelineTab }) {
  if (tab === 'all') {
    return <ListMessage text="まだ投稿がありません。最初の投稿をしてみましょう" />
  }
  return (
    <div className="px-4 py-8 text-center text-muted">
      <p className="mt-0 mb-3">フォローした人の投稿がここに出ます</p>
      <SearchUsersPlaceholder />
    </div>
  )
}

/**
 * 投稿の一覧（R-204〜R-206・02 の6章）と、編集（S-05）・削除（S-06）。
 * タイムライン（S-03）とプロフィール（S-07）で使う。
 * 下から 300px 手前まで来たら、続きの20件を読む
 */
export function TimelineFeed({ query, empty, onPostRemoved }: TimelineFeedProps) {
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

  const remove = (post: Post) => {
    void removePost(queryClient, post.id)
    onPostRemoved?.(post)
  }

  const confirmDelete = (post: Post) => {
    setDeleting(null)
    // 途中で別の人に替わっていたら、次の人に知らせない（2026-12-29 の再レビュー L1）。
    // 消えた投稿は、だれの一覧からも外してよいので、外すのは続ける
    const sameUser = () => post.author.id === getCurrentUserId()
    deletePost(post.id).then(
      () => {
        remove(post)
        if (sameUser()) {
          showToast('投稿を削除しました')
        }
      },
      (error: unknown) => {
        // もうない投稿は、サーバーの文を出して、一覧から外す（03 の6章）
        if (error instanceof ApiError && error.status === 404) {
          remove(post)
          if (sameUser()) {
            showToast(error.message)
          }
          return
        }
        if (!sameUser()) {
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
      {posts.length === 0 && !hasNextPage
        ? empty
        : posts.map((post) => (
            <PostCard key={post.id} post={post} onEdit={setEditing} onDelete={setDeleting} />
          ))}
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
            const gone = editing
            setEditing((current) => (current?.id === gone.id ? null : current))
            remove(gone)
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
