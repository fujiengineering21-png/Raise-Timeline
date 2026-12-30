import {
  useMutationState,
  type MutationFunctionContext,
  type QueryClient,
} from '@tanstack/react-query'
import { getCurrentUserId } from '../../api/client'
import { followUser, unfollowUser, type FollowResult } from './profileApi'
import { knownFollowing, markMineStale, setFollowResult } from './profileQuery'

/** 1回押した分。following は、押したあとの状態（フォローする・やめる） */
export interface FollowVariables {
  /** 相手のユーザーID（@ のあと） */
  handle: string
  following: boolean
  /** 押した人。送るときに替わっていたら、送らない */
  userId: number | null
  /** 押した人のユーザーID。自分の側の一覧を「古い」印にするのに使う */
  myHandle: string | null
}

/**
 * 押した分の名札。人と相手ごと（いいねの likeKey と同じ考え方）。
 * 同じ名札の送信は、TanStack Query の scope で1つずつ順に送る（画面を移っても続く）。
 * 送る途中の分は、どの画面のボタンからも useMutationState で読める
 */
export function followKey(userId: number | null, handle: string) {
  return ['follow', userId, handle] as const
}

export function followScope(userId: number | null, handle: string): string {
  return `follow:${userId ?? 'guest'}:${handle}`
}

/** この分より後に押されて、まだ済んでいない分があるか（あれば、そちらで送る） */
export function hasLaterFollowWish(client: QueryClient, variables: FollowVariables): boolean {
  const pending = client.getMutationCache().findAll({
    mutationKey: followKey(variables.userId, variables.handle),
    exact: true,
    status: 'pending',
  })
  const index = pending.findIndex((mutation) => mutation.state.variables === variables)
  return index >= 0 && index < pending.length - 1
}

/**
 * 押した分を送る。送らずに済むときは送らず、null を返す（いいねの sendLike と同じ）。
 * - 人が替わっていた：前の人の操作を、次の人のフォローとして送らない
 * - あとで押した分がある：最後に押した分だけを送ればよい
 * - サーバーがもうその状態：送らない（フォロー → やめる → フォロー、と押したときなど）
 */
export function sendFollow(
  variables: FollowVariables,
  context: MutationFunctionContext,
): Promise<FollowResult | null> {
  const { client } = context
  if (getCurrentUserId() !== variables.userId) {
    return Promise.resolve(null)
  }
  if (hasLaterFollowWish(client, variables)) {
    return Promise.resolve(null)
  }
  if (knownFollowing(client, variables.handle) === variables.following) {
    return Promise.resolve(null)
  }
  return variables.following ? followUser(variables.handle) : unfollowUser(variables.handle)
}

/**
 * 返事（サーバーの値）を、プロフィールと一覧の覚えている値に入れる。
 * 人が替わっていたら、次の人の画面には入れない。
 * 入れ終わってから、次に押した分を送る（入れた値で、送るかどうかを決めるため）
 */
export async function saveFollow(
  result: FollowResult | null,
  variables: FollowVariables,
  client: QueryClient,
): Promise<void> {
  if (!result || getCurrentUserId() !== variables.userId) {
    return
  }
  await setFollowResult(client, variables.handle, result)
  if (variables.myHandle) {
    await markMineStale(client, variables.myHandle)
  }
}

/**
 * 送る途中の、最後に押した状態（ほかの画面で押した分も）。なければ undefined。
 * プロフィールのフォロワーの数も、これで「押した分」を足して出す
 */
export function useFollowWish(handle: string): boolean | undefined {
  const wishes = useMutationState({
    filters: { mutationKey: followKey(getCurrentUserId(), handle), exact: true, status: 'pending' },
    select: (mutation) => (mutation.state.variables as FollowVariables).following,
  })
  return wishes.at(-1)
}
