import { infiniteQueryOptions, type InfiniteData, type QueryClient } from '@tanstack/react-query'
import { fetchTimeline, type Post, type TimelinePage, type TimelineTab } from '../posts/postApi'

/** 一覧の1回分。最初の回だけ、読んだときのいちばん上の ID を覚える（お知らせの since） */
export interface FeedPage extends TimelinePage {
  /**
   * サーバーから読んだときの、いちばん上の投稿の ID（0件なら 0）。最初の回だけ入る。
   * 自分の投稿を上に足しても変えない（足した投稿の ID で聞くと、その間のほかの人の投稿を見落とすため）
   */
  sinceId: number | null
}

export type Feed = InfiniteData<FeedPage>

const TABS: readonly TimelineTab[] = ['all', 'following']

export function timelineKey(tab: TimelineTab) {
  return ['timeline', tab] as const
}

/**
 * タイムラインの読み方（R-204〜R-207）。
 * - 他の人の新しい投稿は、自動では入れない（R-207）。画面に戻った・つながり直したときにも読み直さない
 * - 画面やタブを離れたら覚えておかない。開き直す・タブを替えると、最新の20件を読む（R-207・3.4）
 */
export function timelineQueryOptions(tab: TimelineTab) {
  return infiniteQueryOptions({
    queryKey: timelineKey(tab),
    queryFn: async ({ pageParam }): Promise<FeedPage> => {
      const page = await fetchTimeline(tab, pageParam)
      return { ...page, sinceId: pageParam === null ? (page.items[0]?.id ?? 0) : null }
    },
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

/**
 * 自分の投稿を、いちばん上に足す（R-306）。
 * 自分の投稿は「すべて」にも「フォロー中」にも出る（R-201・R-202）ので、両方に足す
 */
export function prependPost(client: QueryClient, post: Post): void {
  for (const tab of TABS) {
    client.setQueryData<Feed>(timelineKey(tab), (feed) =>
      feed
        ? mapItems(feed, (items, index) =>
            index === 0 ? [post, ...items.filter((item) => item.id !== post.id)] : items,
          )
        : feed,
    )
  }
}

/** 編集した投稿に入れ替える。並び順は変えない（R-308） */
export function replacePost(client: QueryClient, post: Post): void {
  client.setQueriesData<Feed>({ queryKey: ['timeline'] }, (feed) =>
    feed
      ? mapItems(feed, (items) => items.map((item) => (item.id === post.id ? post : item)))
      : feed,
  )
}

/** 一覧から投稿を外す（R-310。404 のときも外す） */
export function removePost(client: QueryClient, id: number): void {
  client.setQueriesData<Feed>({ queryKey: ['timeline'] }, (feed) =>
    feed ? mapItems(feed, (items) => items.filter((item) => item.id !== id)) : feed,
  )
}
