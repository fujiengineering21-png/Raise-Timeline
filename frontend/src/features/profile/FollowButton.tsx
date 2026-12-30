import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { ApiError, getCurrentUserId, isConnectionOrServerFailure } from '../../api/client'
import { BUTTON_DARK, BUTTON_OUTLINE, BUTTON_UNFOLLOW } from '../../components/buttonStyles'
import { useToast } from '../../components/useToast'
import { useAuth } from '../auth/useAuth'
import { TOO_MANY_REQUESTS } from '../posts/LikeButton'
import {
  followKey,
  followScope,
  hasLaterFollowWish,
  saveFollow,
  sendFollow,
  useFollowWish,
} from './followMutation'

/** 通信の失敗・サーバーの不具合のときの文（07 の6章） */
export const FOLLOW_FAILED = 'フォローできませんでした。もう一度お試しください'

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
  return FOLLOW_FAILED
}

/** 見た目：まだ（黒）・フォロー中（白）・フォロー中でマウスを置いた（赤の文字） */
function buttonClass(following: boolean, unfollowHover: boolean): string {
  if (!following) {
    return BUTTON_DARK
  }
  return unfollowHover ? BUTTON_UNFOLLOW : BUTTON_OUTLINE
}

interface FollowButtonProps {
  handle: string
  /** サーバーで確かめられた状態（覚えているプロフィール・一覧の値） */
  following: boolean
}

/**
 * フォローのボタン（R-701〜R-706。モックの parts.js の followButton）。
 * いいねのボタン（LikeButton）と同じ仕組みで送る。
 * - 押したらすぐ、ボタンを変える（送る途中の、最後に押した状態を出す）
 * - 送るのは1つずつ順に（TanStack Query の scope）。画面を移っても、この順は続く。
 *   最後に押した状態にサーバーがもうなっていれば、続けて送らない
 * - 返事は、プロフィールと一覧の覚えている値に入れる。読み直しの途中なら、読み直しをやり直す
 * - 失敗したら、覚えている値（サーバーで確かめられた値）に戻る
 * - 押している途中に人が替わったら、前の人の分を送らず、返事も使わない
 * - フォロー中のボタンにマウスを置くと「フォローをやめる」（赤）
 */
export function FollowButton({ handle, following }: FollowButtonProps) {
  const showToast = useToast()
  const { state } = useAuth()
  const userId = getCurrentUserId()
  const myHandle = state.status === 'authenticated' ? state.user.handle : null
  const [hover, setHover] = useState(false)

  const { mutate } = useMutation({
    mutationKey: followKey(userId, handle),
    scope: { id: followScope(userId, handle) },
    // 通信が切れていても、待たずに送って失敗させる（元の見た目に戻して知らせる）
    networkMode: 'always',
    mutationFn: sendFollow,
    onSuccess: (result, variables, _onMutateResult, context) =>
      saveFollow(result, variables, context.client),
    onError: (error, variables, _onMutateResult, context) => {
      // 人が替わった・あとで押した分がある（そちらが送って、結果を知らせる）ときは、知らせない
      if (
        getCurrentUserId() !== variables.userId ||
        hasLaterFollowWish(context.client, variables)
      ) {
        return
      }
      const message = failureMessage(error)
      if (message) {
        showToast(message)
      }
    },
  })

  const shown = useFollowWish(handle) ?? following
  const unfollowHover = shown && hover

  return (
    <button
      type="button"
      aria-pressed={shown}
      className={`${buttonClass(shown, unfollowHover)} min-w-[108px]`}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onClick={() => {
        // 押したあとは、ふつうの見た目で出す（マウスを置いたままでも、すぐ赤にしない）
        setHover(false)
        mutate({ handle, following: !shown, userId, myHandle })
      }}
    >
      {shown ? (unfollowHover ? 'フォローをやめる' : 'フォロー中') : 'フォローする'}
    </button>
  )
}
