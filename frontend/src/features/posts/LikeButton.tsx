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
  /** 親から最後に受け取った、読んだ回の番号。変わったら、値が同じでもそろえ直す */
  syncKey: number | undefined
  /** サーバーで確かめられた値。失敗したら、ここへ戻す */
  confirmed: LikeView
  /** 画面に出す値。押したらすぐ変える（R-405） */
  local: LikeView
  /** 送って、返事を待っている */
  sending: boolean
}

type LikeAction =
  | { type: 'sync'; server: LikeView; syncKey: number | undefined }
  | { type: 'click' }
  | { type: 'answered'; result: LikeResult; next: boolean | null }
  | { type: 'failed' }
  | { type: 'abandon' }

function viewOf(result: LikeResult): LikeView {
  return { liked: result.liked, count: result.likeCount }
}

function reduce(state: LikeState, action: LikeAction): LikeState {
  switch (action.type) {
    case 'sync':
      // 送っている間は、見た目を変えない（押した分が消えてしまうため）
      return state.sending
        ? { ...state, server: action.server, syncKey: action.syncKey }
        : {
            ...state,
            server: action.server,
            syncKey: action.syncKey,
            confirmed: action.server,
            local: action.server,
          }
    case 'click': {
      const { liked, count } = state.local
      return { ...state, local: { liked: !liked, count: count + (liked ? -1 : 1) }, sending: true }
    }
    case 'answered': {
      const confirmed = viewOf(action.result)
      if (action.next === null) {
        return { ...state, confirmed, local: confirmed, sending: false }
      }
      // 待っている間に押し直された。次を送るので、数はサーバーの値から1つ動かして出す
      const count = confirmed.count + (action.next ? 1 : -1)
      return { ...state, confirmed, local: { liked: action.next, count } }
    }
    case 'failed':
      return { ...state, local: state.confirmed, sending: false }
    case 'abandon':
      // 人が替わった。前の人の返事は使わず、親から受け取った値（次の人の値）にそろえる
      return { ...state, confirmed: state.server, local: state.server, sending: false }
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
  /**
   * 投稿を読んだ回の番号（loadStamp）。変わったら、値が前と同じでも、
   * 押したあとの見た目をサーバーの値にそろえ直す（読み直したとき）
   */
  syncKey?: number
}

/**
 * いいねのボタン（R-401〜R-405。モックの parts.js の likeButton）。
 * - 押したらすぐ、ハートと数を変える。失敗したら、確かめられた値に戻す
 * - 送るのは1つずつ。返事を待っている間に押し直されたら、見た目だけ変えて覚えておき、
 *   返事が届いてから、最後の状態と違うときだけ次を送る。追い越して、サーバーとずれないように
 *   （2026-12-29 のレビュー M1・M2）
 * - 押している途中に人が替わったら、前の人の返事を使わない
 * - 一覧のデータ（TanStack Query）は書き換えない。続きの読み込みで、
 *   古い一覧に戻る問題（2026-12-27 の点検 C）を起こさないため。数は、画面を開き直すと新しくなる
 */
export function LikeButton({ post, syncKey }: LikeButtonProps) {
  const showToast = useToast()
  const server: LikeView = { liked: post.likedByMe, count: post.likeCount }
  const [state, dispatch] = useReducer(reduce, {
    server,
    syncKey,
    confirmed: server,
    local: server,
    sending: false,
  })
  // 返事を待っているか・最後に押した状態。返事の中で、描き直しを待たずに読む
  const busy = useRef(false)
  const wanted = useRef(server.liked)

  // 親から新しい値が来た（読み直し・人の切り替え）。描き直しの途中で、そろえる
  if (
    state.syncKey !== syncKey ||
    state.server.liked !== server.liked ||
    state.server.count !== server.count
  ) {
    dispatch({ type: 'sync', server, syncKey })
  }

  /** liked にする（または取り消す）よう送る。返事が届いたら、最後の状態と比べて、次を決める */
  const send = (liked: boolean, sentAs: number | null, confirmedLiked: boolean) => {
    const request = liked ? likePost : unlikePost
    request(post.id).then(
      (result) => {
        if (getCurrentUserId() !== sentAs) {
          busy.current = false
          dispatch({ type: 'abandon' })
          return
        }
        const more = wanted.current !== result.liked
        dispatch({ type: 'answered', result, next: more ? wanted.current : null })
        if (more) {
          send(wanted.current, sentAs, result.liked)
        } else {
          busy.current = false
        }
      },
      (error: unknown) => {
        busy.current = false
        if (getCurrentUserId() !== sentAs) {
          dispatch({ type: 'abandon' })
          return
        }
        dispatch({ type: 'failed' })
        // 最後の状態が、確かめられた値と同じなら、押した人の思いどおりなので知らせない
        const message = wanted.current === confirmedLiked ? null : failureMessage(error)
        if (message) {
          showToast(message)
        }
      },
    )
  }

  const toggle = () => {
    const next = busy.current ? !wanted.current : !state.local.liked
    wanted.current = next
    dispatch({ type: 'click' })
    if (!busy.current) {
      busy.current = true
      send(next, getCurrentUserId(), !next)
    }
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
