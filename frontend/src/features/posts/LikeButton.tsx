import { useMutation, useMutationState } from '@tanstack/react-query'
import { ApiError, getCurrentUserId, isConnectionOrServerFailure } from '../../api/client'
import { Icon } from '../../components/icons'
import { useToast } from '../../components/useToast'
import { formatCount } from './format'
import {
  hasLaterWish,
  likeKey,
  likeScope,
  saveLike,
  sendLike,
  type LikeVariables,
} from './likeMutation'
import type { Post } from './postApi'

/** 通信の失敗・サーバーの不具合のときの文（04 の6章） */
export const LIKE_FAILED = 'いいねできませんでした。もう一度お試しください'

/** 押しすぎ（429）のときの文（04 の6章）。サーバーの制限は、まだ作っていない */
export const TOO_MANY_REQUESTS = '少し時間をおいてお試しください'

/** 失敗したときの文。ログインが切れた（401）は、ログイン画面へ移るので出さない */
function failureMessage(error: unknown): string | null {
  if (error instanceof ApiError) {
    if (error.status === 401) {
      return null
    }
    if (error.status === 404 && !isConnectionOrServerFailure(error)) {
      return error.message
    }
    if (error.status === 429) {
      return TOO_MANY_REQUESTS
    }
  }
  return LIKE_FAILED
}

interface LikeButtonProps {
  post: Post
}

/**
 * いいねのボタン（R-401〜R-405。モックの parts.js の likeButton）。
 * - 押したらすぐ、ハートと数を変える（送る途中の、最後に押した状態を出す）
 * - 送るのは1つずつ順に（TanStack Query の scope）。画面を移っても、この順は続く。
 *   最後に押した状態にサーバーがもうなっていれば、続けて送らない（2026-12-29 の再レビュー M2）
 * - 返事は、一覧と詳細の覚えている投稿に入れる。読み直しの途中なら、読み直しをやり直す
 *   （古い読み直しの返事で、成功したいいねが戻らないように。再レビュー M1）
 * - 失敗したら、覚えている投稿の値（サーバーで確かめられた値）に戻る
 * - 押している途中に人が替わったら、前の人の分を送らず、返事も使わない
 */
export function LikeButton({ post }: LikeButtonProps) {
  const showToast = useToast()
  const userId = getCurrentUserId()
  const key = likeKey(userId, post.id)

  const { mutate } = useMutation({
    mutationKey: key,
    scope: { id: likeScope(userId, post.id) },
    // 通信が切れていても、待たずに送って失敗させる（元の見た目に戻して知らせる。AC-407）
    networkMode: 'always',
    mutationFn: sendLike,
    onSuccess: (result, variables, _onMutateResult, context) =>
      saveLike(result, variables, context.client),
    onError: (error, variables, _onMutateResult, context) => {
      // 人が替わった・あとで押した分がある（そちらが送って、結果を知らせる）ときは、知らせない
      if (getCurrentUserId() !== variables.userId || hasLaterWish(context.client, variables)) {
        return
      }
      const message = failureMessage(error)
      if (message) {
        showToast(message)
      }
    },
  })

  // 送る途中の分（ほかの画面で押した分も）。いちばん後のものが、最後に押した状態
  const wishes = useMutationState({
    filters: { mutationKey: key, exact: true, status: 'pending' },
    select: (mutation) => (mutation.state.variables as LikeVariables).liked,
  })
  const liked = wishes.at(-1) ?? post.likedByMe
  const moved = liked === post.likedByMe ? 0 : liked ? 1 : -1
  const count = Math.max(0, post.likeCount + moved)

  return (
    <button
      type="button"
      aria-pressed={liked}
      aria-label={`いいね ${count}件`}
      className={`-ml-1.5 inline-flex cursor-pointer items-center gap-1.5 rounded-full border-none bg-transparent px-1.5 py-1 text-[13px] hover:bg-[#fde7f1] hover:text-like ${liked ? 'text-like' : 'text-muted'}`}
      onClick={() => mutate({ postId: post.id, liked: !liked, userId })}
    >
      <Icon name={liked ? 'heart' : 'heartLine'} />
      <span aria-hidden="true">{formatCount(count)}</span>
    </button>
  )
}
