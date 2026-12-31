import {
  infiniteQueryOptions,
  type InfiniteData,
  type QueryClient,
  type QueryKey,
} from '@tanstack/react-query'
import { getCurrentUserId } from '../../api/client'
import { setImageRefresher } from '../../lib/imageRefresh'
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

/**
 * 画像の住所だけを新しくする読み直しで、今と同じ範囲を読むための印（2026-12-31 の点検 中1。R-207）。
 * 読み直す間だけ、最初の回の pageParam に入れる。ふつうの最初の回は null（最新の20件）、続きの回は数（cursor）
 */
export interface PinnedTop {
  /** 最初に最新を読んだときの、いちばん上の ID（お知らせの since）。この ID 以下が元の範囲。変えない */
  sinceId: number
  /** sinceId より新しいが、もう一覧に出ている投稿（自分で上に足した投稿）。今の並び順 */
  mine: readonly Post[]
}

/** 自分の投稿を探して読む回数の上限（1回20件。他の人の新しい投稿が多くても、読み続けない） */
const MINE_SEARCH_PAGES = 5

export type FeedParam = number | PinnedTop | null

export function timelineKey(tab: TimelineTab) {
  return ['timeline', tab] as const
}

/** 最初の20件を読む。読んだときのいちばん上の ID を覚える（0件なら 0） */
export async function fetchFirstPage(tab: TimelineTab): Promise<FeedPage> {
  const page = await fetchTimeline(tab, null)
  return { ...page, sinceId: page.items[0]?.id ?? 0 }
}

/**
 * 1回分を読む。
 * - null：最新の20件（いちばん上の ID を、お知らせの since として覚える）
 * - 数：続きの20件
 * - PinnedTop：画像の住所を新しくする読み直し。今いちばん上の投稿より新しい、他の人の投稿は入れない。
 *   since も変えないので、「新しい投稿があります」も消えない（点検 中1）
 */
async function fetchFeedPage(tab: TimelineTab, param: FeedParam): Promise<FeedPage> {
  if (param === null) {
    return fetchFirstPage(tab)
  }
  if (typeof param === 'number') {
    return { ...(await fetchTimeline(tab, param)), sinceId: null }
  }
  return fetchPinnedPage(tab, param)
}

/**
 * 今と同じ範囲を読み直す（点検 中1・再点検の中）。
 * - 元の範囲：since 以下の20件（cursor = since ＋1）。続きの位置も、この返事のものを使う
 * - 自分で上に足した投稿：新しい方から探して、住所の新しい物に替える
 * 他の人の新しい投稿は、どちらにも入れない
 */
async function fetchPinnedPage(tab: TimelineTab, pin: PinnedTop): Promise<FeedPage> {
  const [mine, page] = await Promise.all([fetchMine(tab, pin), fetchTimeline(tab, pin.sinceId + 1)])
  return { ...page, items: [...mine, ...page.items], sinceId: pin.sinceId }
}

/**
 * 自分で上に足した投稿を、読み直して返す。
 * - 探した所に無い投稿は、外す（別の端末で消したなど。再点検の低）
 * - 上限の回数で探し終えられなかったときは、まだ探していない古い投稿だけ、今の物を残す
 *   （他の人の新しい投稿がとても多いとき）
 */
async function fetchMine(tab: TimelineTab, pin: PinnedTop): Promise<Post[]> {
  if (pin.mine.length === 0) {
    return []
  }
  const found = new Map<number, Post>()
  let cursor: number | null = Math.max(...pin.mine.map((post) => post.id)) + 1
  for (
    let count = 0;
    count < MINE_SEARCH_PAGES &&
    cursor !== null &&
    cursor > pin.sinceId + 1 &&
    found.size < pin.mine.length;
    count += 1
  ) {
    const page = await fetchTimeline(tab, cursor)
    for (const post of page.items) {
      if (pin.mine.some((mine) => mine.id === post.id)) {
        found.set(post.id, post)
      }
    }
    cursor = page.nextCursor
  }
  // まだ探していない所：cursor より小さく、since より大きい ID
  const rest = cursor !== null && cursor > pin.sinceId + 1 ? cursor : null
  return pin.mine.flatMap((post) => {
    const fresh = found.get(post.id)
    if (fresh) {
      return [fresh]
    }
    return rest !== null && post.id < rest ? [post] : []
  })
}

/**
 * タイムラインの読み方（R-204〜R-207）。
 * - 他の人の新しい投稿は、自動では入れない（R-207）。画面に戻った・つながり直したときにも読み直さない
 * - 画面やタブを離れたら覚えておかない。開き直す・タブを替えると、最新の20件を読む（R-207・3.4）
 */
export function timelineQueryOptions(tab: TimelineTab) {
  return infiniteQueryOptions({
    queryKey: timelineKey(tab),
    queryFn: ({ pageParam }): Promise<FeedPage> => fetchFeedPage(tab, pageParam),
    initialPageParam: null as FeedParam,
    getNextPageParam: (lastPage): FeedParam | undefined => lastPage.nextCursor,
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

/**
 * 今の最初の回と同じ範囲を読む印を作る。お知らせのない一覧（プロフィールの投稿。sinceId が null）は null
 */
function pinTop(feed: Feed): PinnedTop | null {
  const first = feed.pages[0]
  if (!first || first.sinceId === null) {
    return null
  }
  const sinceId = first.sinceId
  return { sinceId, mine: first.items.filter((post) => post.id > sinceId) }
}

/** 一覧1つの画像の住所を新しくする。範囲の印は、読み直しが終わったら（止められても）外す */
async function refreshFeed(client: QueryClient, queryKey: QueryKey): Promise<void> {
  const feed = client.getQueryData<Feed>(queryKey)
  const pin = feed ? pinTop(feed) : null
  if (!feed || !pin) {
    await client.invalidateQueries({ queryKey, exact: true })
    return
  }
  client.setQueryData<Feed>(queryKey, { ...feed, pageParams: [pin, ...feed.pageParams.slice(1)] })
  try {
    await client.invalidateQueries({ queryKey, exact: true })
  } finally {
    // 印を残すと、ほかの読み直し（アイコンを変えたあとなど）が、古い印で読んでしまう
    client.setQueryData<Feed>(queryKey, (current) =>
      current && current.pageParams[0] === pin
        ? { ...current, pageParams: [null, ...current.pageParams.slice(1)] }
        : current,
    )
  }
}

/**
 * 画像の住所を新しくする（画像が読めなかったときに、imageRefresh から呼ばれる。点検 中1）。
 * お知らせのある一覧（ホーム）は、最初の回を「今の範囲」に替えて読み直す。
 * ほかの一覧（プロフィールの投稿）は、ふつうに読み直す
 */
export async function refreshFeedImages(client: QueryClient): Promise<void> {
  await Promise.all(
    client
      .getQueryCache()
      .findAll(ALL_FEEDS)
      .map((query) => refreshFeed(client, query.queryKey)),
  )
}

setImageRefresher('timeline', (client) => void refreshFeedImages(client))
