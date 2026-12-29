import {
  infiniteQueryOptions,
  type InfiniteData,
  type QueryClient,
  type QueryKey,
} from '@tanstack/react-query'
import { getCurrentUserId } from '../../api/client'
import {
  fetchTimeline,
  type LikeResult,
  type Post,
  type TimelinePage,
  type TimelineTab,
} from '../posts/postApi'

/** 一覧の1回分。最初の回だけ、読んだときのいちばん上の ID を覚える（お知らせの since） */
export interface FeedPage extends TimelinePage {
  /**
   * サーバーから読んだときの、いちばん上の投稿の ID（0件なら 0）。最初の回だけ入る。
   * 自分の投稿を上に足しても変えない（足した投稿の ID で聞くと、その間のほかの人の投稿を見落とすため）
   */
  sinceId: number | null
}

export type Feed = InfiniteData<FeedPage>

export function timelineKey(tab: TimelineTab) {
  return ['timeline', tab] as const
}

/** 最初の20件を読む。読んだときのいちばん上の ID を覚える（0件なら 0） */
export async function fetchFirstPage(tab: TimelineTab): Promise<FeedPage> {
  const page = await fetchTimeline(tab, null)
  return { ...page, sinceId: page.items[0]?.id ?? 0 }
}

/**
 * タイムラインの読み方（R-204〜R-207）。
 * - 他の人の新しい投稿は、自動では入れない（R-207）。画面に戻った・つながり直したときにも読み直さない
 * - 画面やタブを離れたら覚えておかない。開き直す・タブを替えると、最新の20件を読む（R-207・3.4）
 */
export function timelineQueryOptions(tab: TimelineTab) {
  return infiniteQueryOptions({
    queryKey: timelineKey(tab),
    queryFn: async ({ pageParam }): Promise<FeedPage> =>
      pageParam === null
        ? fetchFirstPage(tab)
        : { ...(await fetchTimeline(tab, pageParam)), sinceId: null },
    initialPageParam: null as number | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
}

/** 読んだ投稿を、同じ ID を2回出さずに並べる（AC-206） */
export function feedPosts(feed: Feed | undefined): Post[] {
  if (!feed) {
    return []
  }
  const seen = new Set<number>()
  return feed.pages
    .flatMap((page) => page.items)
    .filter((post) => {
      if (seen.has(post.id)) {
        return false
      }
      seen.add(post.id)
      return true
    })
}

function mapItems(feed: Feed, change: (items: Post[], index: number) => Post[]): Feed {
  return {
    ...feed,
    pages: feed.pages.map((page, index) => ({ ...page, items: change(page.items, index) })),
  }
}

/** 投稿・編集・削除をした回数。読み直しの途中に変わったら、読み直しをやり直す */
const changeCounts = new WeakMap<QueryClient, number>()

function changeCount(client: QueryClient): number {
  return changeCounts.get(client) ?? 0
}

const ALL_FEEDS = { queryKey: ['timeline'] } as const

/**
 * 一覧を書き換える（自分の投稿・編集・削除）。サーバーで変わったあとに呼ぶ。
 * - 続きを読んでいる最中なら、先に止める。止めないと、読み終わったときに
 *   「読み始めた時点の一覧＋続き」で上書きされて、この変更が消える（2026-12-27 の点検 C）。
 *   止めた続きは、目印がまた見える所に来たときに読み直す
 * - 最初の20件を読んでいる最中（まだ一覧がない）なら、読み直す。
 *   サーバーではもう変わっているので、読み直せば変更が入る
 */
async function changeFeeds(
  client: QueryClient,
  change: (feed: Feed, queryKey: QueryKey) => Feed,
): Promise<void> {
  changeCounts.set(client, changeCount(client) + 1)
  await client.cancelQueries(ALL_FEEDS)
  for (const query of client.getQueryCache().findAll(ALL_FEEDS)) {
    if (client.getQueryData<Feed>(query.queryKey)) {
      client.setQueryData<Feed>(query.queryKey, (feed) =>
        feed ? change(feed, query.queryKey) : feed,
      )
    } else {
      void client.refetchQueries({ queryKey: query.queryKey, exact: true })
    }
  }
}

/**
 * 送った投稿が、今ログインしている人のものか。
 * 送っている途中に、ほかのタブで別の人がログインして替わっていたら false。
 * そのときは、前の人の投稿を、次の人の一覧に入れない（入れると「…」まで出る。2026-12-27 の点検 LOW-1）
 */
function isCurrentUsers(post: Post): boolean {
  return post.author.id === getCurrentUserId()
}

/** ほかの人の投稿の一覧（プロフィール S-07 の ['timeline', 'user', ID]）か */
function isOthersFeed(queryKey: QueryKey, post: Post): boolean {
  return queryKey[1] === 'user' && queryKey[2] !== post.author.handle
}

/**
 * 自分の投稿を、いちばん上に足す（R-306）。
 * 自分の投稿は「すべて」にも「フォロー中」にも出る（R-201・R-202）ので、両方に足す。
 * 自分のプロフィールの一覧にも足す。ほかの人のプロフィールの一覧には足さない（その人の投稿ではないため）。
 * 人が替わっていて足さなかったら false
 */
export async function prependPost(client: QueryClient, post: Post): Promise<boolean> {
  if (!isCurrentUsers(post)) {
    return false
  }
  await changeFeeds(client, (feed, queryKey) =>
    isOthersFeed(queryKey, post)
      ? feed
      : mapItems(feed, (items, index) =>
          index === 0 ? [post, ...items.filter((item) => item.id !== post.id)] : items,
        ),
  )
  return true
}

/** 編集した投稿に入れ替える。並び順は変えない（R-308）。人が替わっていて入れ替えなかったら false */
export async function replacePost(client: QueryClient, post: Post): Promise<boolean> {
  if (!isCurrentUsers(post)) {
    return false
  }
  await changeFeeds(client, (feed) =>
    mapItems(feed, (items) => items.map((item) => (item.id === post.id ? post : item))),
  )
  return true
}

/** 覚えている一覧の中から、投稿を探す。なければ undefined */
export function findFeedPost(client: QueryClient, id: number): Post | undefined {
  for (const [, feed] of client.getQueriesData<Feed>(ALL_FEEDS)) {
    const post = feed?.pages.flatMap((page) => page.items).find((item) => item.id === id)
    if (post) {
      return post
    }
  }
  return undefined
}

/**
 * いいねの返事（サーバーの値）を、一覧の投稿に入れる（R-405）。
 * 読み直しの途中なら、読み直しをやり直す（先に出た読み直しの返事は、いいねの前の値かもしれないため。
 * 2026-12-29 の再レビュー M1）
 */
export function setFeedLike(client: QueryClient, id: number, like: LikeResult): Promise<void> {
  return changeFeeds(client, (feed) =>
    mapItems(feed, (items) =>
      items.map((item) =>
        item.id === id ? { ...item, likedByMe: like.liked, likeCount: like.likeCount } : item,
      ),
    ),
  )
}

/** 一覧から投稿を外す（R-310。404 のときも外す） */
export function removePost(client: QueryClient, id: number): Promise<void> {
  return changeFeeds(client, (feed) =>
    mapItems(feed, (items) => items.filter((item) => item.id !== id)),
  )
}

/** 読み直しの結果。stale は、読み直しの途中で一覧が作り直された（書き込まなかった） */
export type ReloadResult = 'reloaded' | 'stale'

/**
 * 最新の20件を読み直して、一覧をその20件にする（R-207。2026-12-27 の点検 G）。
 * - 読めるまでは、今の一覧を残す。失敗したら throw する（一覧はそのまま）
 * - 読んでいる途中に自分が投稿・編集・削除したら、読み直しをやり直す
 *   （先に出た返事には、その変更が入っていないかもしれないため）
 * - 読み直しを始めたときの一覧と、書き込むときの一覧が違えば（または見ている画面がなければ）、書き込まずに 'stale' を返す。
 *   失敗しても throw しない（知らせない）。2026-12-27 の点検 HIGH-1・HIGH-2
 *   - 人が替わった（clear() で消えて、次の人の一覧ができた）：前の人の一覧を次の人に出さない
 *   - タブを替えた（一覧が片づけられた）：戻ったときに、古い一覧を使わずに最新を読む
 */
export async function reloadFeed(client: QueryClient, tab: TimelineTab): Promise<ReloadResult> {
  const key = timelineKey(tab)
  const findFeed = () => client.getQueryCache().find({ queryKey: key, exact: true })
  const target = findFeed()
  // 同じ一覧で、しかも見ている画面がある。続きを読んでいる最中の一覧は、タブを離れても
  // 片づけられずに残るので、「同じ一覧」だけでは替えたことに気づけない（#12 の P7）
  const isCurrent = () =>
    target !== undefined && findFeed() === target && target.getObserversCount() > 0
  let page: FeedPage
  try {
    let before: number
    do {
      before = changeCount(client)
      page = await fetchFirstPage(tab)
    } while (before !== changeCount(client) && isCurrent())
  } catch (error) {
    if (!isCurrent()) {
      return 'stale'
    }
    throw error
  }
  if (!isCurrent()) {
    return 'stale'
  }
  // 続きを読んでいる最中なら止める（読み終わったときに、古い一覧で上書きしないように）
  await client.cancelQueries({ queryKey: key, exact: true })
  if (!isCurrent()) {
    return 'stale'
  }
  client.setQueryData<Feed>(key, { pages: [page], pageParams: [null] })
  return 'reloaded'
}
