import { useReducer, useRef } from 'react'
import { ApiError, getCurrentUserId, isConnectionOrServerFailure } from '../../api/client'
import { Icon } from '../../components/icons'
import { useToast } from '../../components/useToast'
import { formatCount } from './format'
import { likePost, unlikePost, type LikeResult, type Post } from './postApi'

/** 通信の失敗・サーバーの不具合のときの文（04 の6章） */
export const LIKE_FAILED = 'いいねできませんでした。もう一度お試しください'

/** 押しすぎ（429）のときの文（04 の6章）。サーバーの制限は、まだ作っていない */
export const TOO_MANY_REQUESTS = '少し時間をおいてお試しください'

interface LikeView {
  liked: boolean
  count: number
}

interface LikeState {
  /** 親から最後に受け取った、サーバーの値（読み直し・人の切り替えで変わる） */
  server: LikeView
  /** サーバーで確かめられた値。失敗したら、ここへ戻す */
  confirmed: LikeView
  /** 画面に出す値。押したらすぐ変える（R-405） */
  local: LikeView
  /** 返事を待っている数 */
  pending: number
}

type LikeAction =
  | { type: 'sync'; server: LikeView }
  | { type: 'click' }
  | { type: 'done'; result: LikeResult; latest: boolean }
  | { type: 'failed'; latest: boolean }
  | { type: 'abandon' }

/** 返事を1つ待ち終えた。もう待っていなければ、サーバーの値にそろえ直せるようにする */
function settle(state: LikeState, next: Partial<LikeState>): LikeState {
  return { ...state, ...next, pending: Math.max(0, state.pending - 1) }
}

function reduce(state: LikeState, action: LikeAction): LikeState {
  switch (action.type) {
    case 'sync':
      // 待っている返事があるときは、見た目を変えない（押した分が消えてしまうため）
      return state.pending > 0
        ? { ...state, server: action.server }
        : { ...state, server: action.server, confirmed: action.server, local: action.server }
    case 'click': {
      const { liked, count } = state.local
      return {
        ...state,
        local: { liked: !liked, count: count + (liked ? -1 : 1) },
        pending: state.pending + 1,
      }
    }
    case 'done': {
      const confirmed = { liked: action.result.liked, count: action.result.likeCount }
      return settle(state, { confirmed, local: action.latest ? confirmed : state.local })
    }
    case 'failed':
      return settle(state, { local: action.latest ? state.confirmed : state.local })
    case 'abandon': {
      // 人が替わった。前の人の返事は使わず、親から受け取った値（次の人の値）にそろえる
      const done = state.pending <= 1
      return settle(state, done ? { confirmed: state.server, local: state.server } : {})
    }
  }
}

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
 * - 押したらすぐ、ハートと数を変える。失敗したら、確かめられた値に戻す
 * - 連打したときは、最後に押した分の返事だけで見た目を決める
 * - 押している途中に人が替わったら、前の人の返事を使わない
 * - 一覧のデータ（TanStack Query）は書き換えない。続きの読み込みで、
 *   古い一覧に戻る問題（2026-12-27 の点検 C）を起こさないため。数は、画面を開き直すと新しくなる
 */
export function LikeButton({ post }: LikeButtonProps) {
  const showToast = useToast()
  const server: LikeView = { liked: post.likedByMe, count: post.likeCount }
  const [state, dispatch] = useReducer(reduce, {
    server,
    confirmed: server,
    local: server,
    pending: 0,
  })
  const ticket = useRef(0)

  // 親から新しい値が来た（読み直し・人の切り替え）。描き直しの途中で、そろえる
  if (state.server.liked !== server.liked || state.server.count !== server.count) {
    dispatch({ type: 'sync', server })
  }

  const toggle = () => {
    const sentAs = getCurrentUserId()
    const request = state.local.liked ? unlikePost : likePost
    ticket.current += 1
    const mine = ticket.current
    dispatch({ type: 'click' })
    request(post.id).then(
      (result) => {
        if (getCurrentUserId() !== sentAs) {
          dispatch({ type: 'abandon' })
          return
        }
        dispatch({ type: 'done', result, latest: mine === ticket.current })
      },
      (error: unknown) => {
        if (getCurrentUserId() !== sentAs) {
          dispatch({ type: 'abandon' })
          return
        }
        const latest = mine === ticket.current
        dispatch({ type: 'failed', latest })
        const message = latest ? failureMessage(error) : null
        if (message) {
          showToast(message)
        }
      },
    )
  }

  const { liked, count } = state.local
  return (
    <button
      type="button"
      aria-pressed={liked}
      aria-label={`いいね ${count}件`}
      className={`-ml-1.5 inline-flex cursor-pointer items-center gap-1.5 rounded-full border-none bg-transparent px-1.5 py-1 text-[13px] hover:bg-[#fde7f1] hover:text-like ${liked ? 'text-like' : 'text-muted'}`}
      onClick={toggle}
    >
      <Icon name={liked ? 'heart' : 'heartLine'} />
      <span aria-hidden="true">{formatCount(count)}</span>
    </button>
  )
}
