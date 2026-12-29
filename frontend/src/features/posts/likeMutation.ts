import type { MutationFunctionContext, QueryClient } from '@tanstack/react-query'
import { getCurrentUserId } from '../../api/client'
import { postKey, setDetailLike } from '../postDetail/postDetailQuery'
import { findFeedPost, setFeedLike } from '../timeline/timelineQuery'
import { likePost, unlikePost, type LikeResult, type Post } from './postApi'

/** 1回押した分。liked は、押したあとの状態（いいね・取り消し） */
export interface LikeVariables {
  postId: number
  liked: boolean
  /** 押した人。送るときに替わっていたら、送らない */
  userId: number | null
}

/**
 * 押した分の名札。人と投稿ごと。
 * 同じ名札の送信は、TanStack Query の scope で1つずつ順に送る（画面を移っても続く）。
 * 送る途中の分は、どの画面のボタンからも useMutationState で読める
 */
export function likeKey(userId: number | null, postId: number) {
  return ['like', userId, postId] as const
}

export function likeScope(userId: number | null, postId: number): string {
  return `like:${userId ?? 'guest'}:${postId}`
}

/** この分より後に押されて、まだ済んでいない分があるか（あれば、そちらで送る） */
export function hasLaterWish(client: QueryClient, variables: LikeVariables): boolean {
  const pending = client.getMutationCache().findAll({
    mutationKey: likeKey(variables.userId, variables.postId),
    exact: true,
    status: 'pending',
  })
  const index = pending.findIndex((mutation) => mutation.state.variables === variables)
  return index >= 0 && index < pending.length - 1
}

/** サーバーで確かめられた、今のいいねの状態（覚えている投稿の値）。分からなければ undefined */
function knownLiked(client: QueryClient, postId: number): boolean | undefined {
  const post = client.getQueryData<Post>(postKey(postId)) ?? findFeedPost(client, postId)
  return post?.likedByMe
}

/**
 * 押した分を送る。送らずに済むときは送らず、null を返す。
 * - 人が替わっていた：前の人の操作を、次の人のいいねとして送らない
 * - あとで押した分がある：最後に押した分だけを送ればよい
 * - サーバーがもうその状態：送らない（いいね → 取り消し → いいね、と押したときなど）
 */
export function sendLike(
  variables: LikeVariables,
  context: MutationFunctionContext,
): Promise<LikeResult | null> {
  const { client } = context
  // 画面では、人が替わると clear() で順番待ちの列ごと消えるので、ここまで来ない。
  // それでも、前の人の分を次の人の鍵で送らないよう、ここでも確かめる（likeMutation.test.ts）
  if (getCurrentUserId() !== variables.userId) {
    return Promise.resolve(null)
  }
  if (hasLaterWish(client, variables)) {
    return Promise.resolve(null)
  }
  if (knownLiked(client, variables.postId) === variables.liked) {
    return Promise.resolve(null)
  }
  return variables.liked ? likePost(variables.postId) : unlikePost(variables.postId)
}

/**
 * 返事（サーバーの値）を、一覧と詳細の覚えている投稿に入れる。
 * 人が替わっていたら、次の人の画面には入れない。
 * 入れ終わってから、次に押した分を送る（入れた値で、送るかどうかを決めるため）
 */
export async function saveLike(
  result: LikeResult | null,
  variables: LikeVariables,
  client: QueryClient,
): Promise<void> {
  if (!result || getCurrentUserId() !== variables.userId) {
    return
  }
  await Promise.all([
    setFeedLike(client, variables.postId, result),
    setDetailLike(client, variables.postId, result),
  ])
}
