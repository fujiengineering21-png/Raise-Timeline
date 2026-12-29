import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { ApiError, getCurrentUserId, isConnectionOrServerFailure } from '../../api/client'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { ListMessage, Skeletons } from '../../components/ListStates'
import { Spinner } from '../../components/Spinner'
import { useToast } from '../../components/useToast'
import { LoadMoreTrigger } from '../timeline/LoadMoreTrigger'
import { deleteComment, type Comment } from './commentApi'
import { CommentItem } from './CommentItem'
import {
  commentsQueryOptions,
  feedComments,
  postKey,
  removeComment,
  setCommentCount,
} from './postDetailQuery'

const DELETE_FAILED = '削除できませんでした。もう一度お試しください'

interface CommentListProps {
  postId: number
}

/**
 * コメントの一覧（R-504・R-505）と削除（R-508）。
 * 古い順に20件ずつ。下から 300px 手前まで来たら、続きの20件を読む
 */
export function CommentList({ postId }: CommentListProps) {
  const queryClient = useQueryClient()
  const showToast = useToast()
  const [deleting, setDeleting] = useState<Comment | null>(null)
  const query = useInfiniteQuery(commentsQueryOptions(postId))
  const { data, isPending, isError, hasNextPage, isFetchingNextPage, isFetchNextPageError } = query
  const comments = feedComments(data)

  const loadMore = () => {
    if (hasNextPage && !isFetchingNextPage) {
      void query.fetchNextPage()
    }
  }

  const confirmDelete = (comment: Comment) => {
    setDeleting(null)
    const sentAs = getCurrentUserId()
    deleteComment(comment.id).then(
      (count) => {
        // 消している途中に別の人に替わっていたら、次の人の画面を書き換えない
        if (getCurrentUserId() !== sentAs) {
          return
        }
        void removeComment(queryClient, postId, comment.id)
        setCommentCount(queryClient, postId, count)
        showToast('コメントを削除しました')
      },
      (error: unknown) => {
        if (getCurrentUserId() !== sentAs) {
          return
        }
        // もうないコメントは、黙って一覧から外す（05 の6章）。数は、投稿を読み直して合わせる
        if (error instanceof ApiError && error.status === 404) {
          void removeComment(queryClient, postId, comment.id)
          void queryClient.refetchQueries({ queryKey: postKey(postId), exact: true })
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
    return <Skeletons count={2} />
  }
  if (isError && !data) {
    return (
      <ListMessage text="コメントを読み込めませんでした" onRetry={() => void query.refetch()} />
    )
  }

  return (
    <>
      {comments.length === 0 && !hasNextPage ? (
        <ListMessage text="まだコメントはありません。最初のコメントを書いてみましょう" />
      ) : (
        comments.map((comment) => (
          <CommentItem key={comment.id} comment={comment} onDelete={setDeleting} />
        ))
      )}
      {isFetchingNextPage && <Spinner />}
      {isFetchNextPageError && !isFetchingNextPage && (
        <ListMessage text="続きを読み込めませんでした" onRetry={() => void query.fetchNextPage()} />
      )}
      {hasNextPage && !isFetchingNextPage && !isFetchNextPageError && (
        <LoadMoreTrigger key={data.pages.length} onVisible={loadMore} />
      )}
      {deleting && (
        <ConfirmDialog
          message="このコメントを削除しますか？元に戻せません"
          okLabel="削除する"
          danger
          onConfirm={() => confirmDelete(deleting)}
          onCancel={() => setDeleting(null)}
        />
      )}
    </>
  )
}
