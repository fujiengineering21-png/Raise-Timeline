import { InfiniteQueryObserver, QueryClient } from '@tanstack/react-query'
import { http, HttpResponse } from 'msw'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fail, makePost, myPost } from '../../test/fixtures'
import { server } from '../../test/server'
import { postsDesc, serveTimeline } from '../../test/timeline'
import type { Post } from '../posts/postApi'
import { refreshFeedImages, timelineKey, timelineQueryOptions, type Feed } from './timelineQuery'

/** 画像の住所を新しくする読み直し（点検 中1・再点検）。画面を使わずに、覚えている一覧だけで確かめる */
describe('refreshFeedImages', () => {
  const clients: QueryClient[] = []

  function newClient(): QueryClient {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    clients.push(client)
    return client
  }

  const stops: (() => void)[] = []

  afterEach(() => {
    for (const stop of stops.splice(0)) {
      stop()
    }
    for (const client of clients.splice(0)) {
      client.clear()
    }
  })

  /** ホームの「すべて」を、画面で見ている形で読む（読み直しは、見ている一覧だけが動く） */
  async function openFeed(client: QueryClient): Promise<void> {
    const observer = new InfiniteQueryObserver(client, timelineQueryOptions('all'))
    stops.push(observer.subscribe(() => undefined))
    await vi.waitFor(() => expect(client.getQueryData(timelineKey('all'))).toBeDefined())
  }

  /** 自分の投稿を、いちばん上に足したことにする（prependPost と同じ形） */
  function prependMine(client: QueryClient, ...posts: Post[]): void {
    client.setQueryData<Feed>(timelineKey('all'), (feed) =>
      feed
        ? {
            ...feed,
            pages: feed.pages.map((page, index) =>
              index === 0 ? { ...page, items: [...posts, ...page.items] } : page,
            ),
          }
        : feed,
    )
  }

  function firstIds(client: QueryClient): number[] {
    return (
      client.getQueryData<Feed>(timelineKey('all'))?.pages[0]?.items.map((post) => post.id) ?? []
    )
  }

  it('ホームは今の範囲で読み直し、終わったら範囲の印を外す（ほかの読み直しで古い印を使わない）', async () => {
    const calls = serveTimeline(postsDesc(3))
    const client = newClient()
    await openFeed(client)

    await refreshFeedImages(client)

    // 元の範囲（since の 3 以下）を読む
    expect(calls.map((params) => params.get('cursor'))).toEqual([null, '4'])
    const feed = client.getQueryData<Feed>(timelineKey('all'))
    expect(feed?.pages[0]?.sinceId).toBe(3)
    expect(feed?.pageParams[0]).toBeNull()
  })

  it('お知らせのない一覧（プロフィールの投稿）は、ふつうに読み直す', async () => {
    const client = newClient()
    const key = ['timeline', 'user', 'jiro'] as const
    client.setQueryData<Feed>(key, {
      pages: [{ items: [makePost(1)], nextCursor: null, sinceId: null }],
      pageParams: [null],
    })
    const invalidate = vi.spyOn(client, 'invalidateQueries')

    await refreshFeedImages(client)

    expect(invalidate).toHaveBeenCalledWith({ queryKey: key, exact: true })
    expect(client.getQueryData<Feed>(key)?.pageParams).toEqual([null])
  })

  it('ほかの所で消された自分の投稿は、探し終えても無ければ外す（再点検の低）', async () => {
    serveTimeline(postsDesc(3))
    const client = newClient()
    await openFeed(client)
    // 自分で 5 を足したが、別の端末で消した（サーバーにはない）
    prependMine(client, myPost(5))

    await refreshFeedImages(client)

    expect(firstIds(client)).toEqual([3, 2, 1])
  })

  it('他の人の新しい投稿が多く、上限の回数で届かなかった自分の投稿は、今の物を残す。探した所で無い投稿は外す', async () => {
    const posts = postsDesc(3)
    const calls = serveTimeline(posts)
    const client = newClient()
    await openFeed(client)
    const OLD = 'https://images.test/posts/old.jpg'
    const NEW = 'https://images.test/posts/new.jpg'
    // 自分で 4・50・106 を足した。50 は別の端末で消した
    prependMine(
      client,
      myPost(106, { imageUrl: OLD }),
      myPost(50, { imageUrl: OLD }),
      myPost(4, { imageUrl: OLD }),
    )
    // サーバーでは、自分の 4 のあとに、他の人が 5〜105（50 を除く）を投稿し、自分が 106 を投稿した
    const others = Array.from({ length: 101 }, (_, index) => 105 - index)
      .filter((id) => id !== 50)
      .map((id) => makePost(id))
    posts.unshift(myPost(106, { imageUrl: NEW }), ...others, myPost(4, { imageUrl: NEW }))
    const before = calls.length

    await refreshFeedImages(client)

    const items = client.getQueryData<Feed>(timelineKey('all'))?.pages[0]?.items ?? []
    // 5回で 106〜6 まで探した。50 は探した所に無いので外し、まだ探していない 4 は今の物を残す
    expect(items.map((post) => post.id)).toEqual([106, 4, 3, 2, 1])
    expect(items[0]?.imageUrl).toBe(NEW)
    expect(items[1]?.imageUrl).toBe(OLD)
    // 自分の投稿を探すのは5回まで。元の範囲を読むのが1回
    expect(calls.length - before).toBe(6)
  })

  it('読み直しに失敗しても、範囲の印は外す。一覧はそのまま', async () => {
    serveTimeline(postsDesc(3))
    const client = newClient()
    await openFeed(client)
    server.use(
      http.get('/api/timeline', () =>
        HttpResponse.json(fail('INTERNAL_ERROR', 'サーバーでエラーが起きました'), { status: 500 }),
      ),
    )

    await refreshFeedImages(client)

    const feed = client.getQueryData<Feed>(timelineKey('all'))
    expect(feed?.pageParams[0]).toBeNull()
    expect(firstIds(client)).toEqual([3, 2, 1])
  })
})
