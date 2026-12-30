import {
  infiniteQueryOptions,
  queryOptions,
  type InfiniteData,
  type QueryClient,
  type QueryKey,
} from '@tanstack/react-query'
import type { FeedPage } from '../timeline/timelineQuery'
import {
  fetchFollowList,
  fetchProfile,
  fetchUserPosts,
  type FollowKind,
  type FollowPage,
  type FollowResult,
  type FollowRow,
  type Profile,
} from './profileApi'

export type FollowFeed = InfiniteData<FollowPage>

/** 人の行の一覧（フォローの一覧・検索の結果）。続きの番号の形は、一覧ごとに違う */
type RowFeed = InfiniteData<{ items: FollowRow[] }>

/**
 * 画面を離れたら覚えておかない。開き直すと、最新を読む（タイムライン・投稿詳細と同じ）。
 * 画面に戻った・つながり直したときには、読み直さない
 */
export const FRESH_ON_OPEN = {
  staleTime: Infinity,
  gcTime: 0,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
} as const

export function profileKey(handle: string) {
  return ['profile', handle] as const
}

/**
 * その人の投稿の一覧。タイムラインと同じ ['timeline', …] で始める。
 * いいね・編集・削除で一覧を書き換える所（timelineQuery の changeFeeds）が、この一覧も一緒に直すため
 */
export function userFeedKey(handle: string) {
  return ['timeline', 'user', handle] as const
}

export function followListKey(handle: string, kind: FollowKind) {
  return ['follows', handle, kind] as const
}

/**
 * ユーザー検索（S-10）の結果。q は住所の言葉のまま。
 * フォローの返事で行を書き換える（setFollowResult）ので、ここに置く
 */
export function userSearchKey(q: string) {
  return ['userSearch', q] as const
}

/** 人の行が並ぶ一覧の全部：フォロー中・フォロワーの一覧と、検索の結果 */
const ROW_LISTS = [{ queryKey: ['follows'] }, { queryKey: ['userSearch'] }] as const

/** プロフィール1人分（S-07） */
export function profileQueryOptions(handle: string) {
  return queryOptions({
    queryKey: profileKey(handle),
    queryFn: () => fetchProfile(handle),
    ...FRESH_ON_OPEN,
  })
}

/** その人の投稿。新しい順に20件ずつ（R-602）。お知らせは出さないので、sinceId は使わない */
export function userPostsQueryOptions(handle: string) {
  return infiniteQueryOptions({
    queryKey: userFeedKey(handle),
    queryFn: async ({ pageParam }): Promise<FeedPage> => ({
      ...(await fetchUserPosts(handle, pageParam)),
      sinceId: null,
    }),
    initialPageParam: null as number | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    ...FRESH_ON_OPEN,
  })
}

/** フォロー中・フォロワーの一覧。新しくフォローした順に20人ずつ（R-709） */
export function followListQueryOptions(handle: string, kind: FollowKind) {
  return infiniteQueryOptions({
    queryKey: followListKey(handle, kind),
    queryFn: ({ pageParam }) => fetchFollowList(handle, kind, pageParam),
    initialPageParam: null as number | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    ...FRESH_ON_OPEN,
  })
}

/**
 * 読んだ行を、同じ人を2回出さずに並べる。
 * 続きを読む間に、フォローが増えたり（一覧）、人が増えたり（検索）すると、ずれて重なるため
 */
export function feedRows(feed: RowFeed | undefined): FollowRow[] {
  if (!feed) {
    return []
  }
  const seen = new Set<number>()
  return feed.pages
    .flatMap((page) => page.items)
    .filter((row) => {
      if (seen.has(row.user.id)) {
        return false
      }
      seen.add(row.user.id)
      return true
    })
}

/** 覚えている所（プロフィール・一覧・検索の結果）から、その人をフォローしているかを探す。なければ undefined */
export function knownFollowing(client: QueryClient, handle: string): boolean | undefined {
  const profile = client.getQueryData<Profile>(profileKey(handle))
  if (profile) {
    return profile.isFollowing
  }
  for (const filters of ROW_LISTS) {
    for (const [, feed] of client.getQueriesData<RowFeed>(filters)) {
      const row = feed?.pages
        .flatMap((page) => page.items)
        .find((item) => item.user.handle === handle)
      if (row) {
        return row.isFollowing
      }
    }
  }
  return undefined
}

/**
 * 覚えている値を書き換える。読み直しの途中なら、止めてから書き、もう一度読む。
 * 止めないと、あとから届く読み直しの返事（フォローの前の値かもしれない）で戻ってしまう
 * （いいねの setDetailLike と同じ。2026-12-29 の再レビュー M1）
 */
async function rewrite<T>(client: QueryClient, queryKey: QueryKey, change: (data: T) => T) {
  const query = client.getQueryCache().find({ queryKey, exact: true })
  if (!query) {
    return
  }
  const reading = query.state.fetchStatus === 'fetching'
  await client.cancelQueries({ queryKey, exact: true })
  client.setQueryData<T>(queryKey, (data) => (data === undefined ? data : change(data)))
  if (reading) {
    void client.refetchQueries({ queryKey, exact: true })
  }
}

/**
 * フォローの返事（サーバーの値）を、覚えている所に入れる（R-704・R-705）。
 * - その人のプロフィール：フォローしているか・フォロワーの数
 * - どの一覧・検索の結果でも、その人の行：フォローしているか
 */
export async function setFollowResult(
  client: QueryClient,
  handle: string,
  result: FollowResult,
): Promise<void> {
  const lists = ROW_LISTS.flatMap((filters) => client.getQueryCache().findAll(filters)).map(
    (query) =>
      rewrite<RowFeed>(client, query.queryKey, (feed) => ({
        ...feed,
        pages: feed.pages.map((page) => ({
          ...page,
          items: page.items.map((row) =>
            row.user.handle === handle ? { ...row, isFollowing: result.following } : row,
          ),
        })),
      })),
  )
  await Promise.all([
    rewrite<Profile>(client, profileKey(handle), (profile) => ({
      ...profile,
      isFollowing: result.following,
      followerCount: result.followerCount,
    })),
    ...lists,
  ])
}

/**
 * 自分の側で変わる所を「古い」印にする（R-710）。今は読み直さず、次に開いたときに読む。
 * - 自分のプロフィール（フォロー中の数）と、自分の「フォロー中」の一覧
 * - タイムラインの「フォロー中」（その人の投稿が出る・出なくなる）
 */
export async function markMineStale(client: QueryClient, myHandle: string): Promise<void> {
  await Promise.all([
    client.invalidateQueries({ queryKey: profileKey(myHandle), refetchType: 'none' }),
    client.invalidateQueries({ queryKey: ['follows', myHandle], refetchType: 'none' }),
    client.invalidateQueries({ queryKey: ['timeline', 'following'], refetchType: 'none' }),
  ])
}

/** 自分の投稿を消したら、プロフィールの「N件の投稿」を1減らす */
export function decreasePostCount(client: QueryClient, handle: string): void {
  client.setQueryData<Profile>(profileKey(handle), (profile) =>
    profile ? { ...profile, postCount: Math.max(0, profile.postCount - 1) } : profile,
  )
}
