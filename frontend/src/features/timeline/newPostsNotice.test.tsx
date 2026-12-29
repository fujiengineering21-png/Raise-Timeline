import { act, screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { makePost, myPost, ok } from '../../test/fixtures'
import { openHome, postInput, postsDesc, serveTimeline, submitButton } from '../../test/timeline'
import { scrollToMock } from '../../test/scroll'
import { server } from '../../test/server'
import { TAB_STORAGE_KEY } from './tabStorage'
import { NEW_POSTS_CHECK_MS } from './useNewPostsCheck'

const NOTICE = '新しい投稿があります'

/** GET /api/timeline/has-new の作り物。answer が true なら「ある」。届いた since を覚える */
function serveHasNew(answer: () => boolean | 'error' = () => true): URLSearchParams[] {
  const calls: URLSearchParams[] = []
  server.use(
    http.get('/api/timeline/has-new', ({ request }) => {
      calls.push(new URL(request.url).searchParams)
      const result = answer()
      if (result === 'error') {
        return HttpResponse.error()
      }
      return HttpResponse.json(ok({ hasNew: result }))
    }),
  )
  return calls
}

/** 30秒すすめる */
function waitInterval() {
  act(() => {
    vi.advanceTimersByTime(NEW_POSTS_CHECK_MS)
  })
}

function setVisibility(state: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: state })
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'))
  })
}

describe('新しい投稿のお知らせ（R-212）', () => {
  beforeEach(() => {
    // 30秒ごとの確かめだけを、作り物の時計にする（通信や画面の待ちは、ふつうに動かす）
    // Testing Library の waitFor は setInterval で待つので、ここでは vi.waitFor（本物の時計で待つ）を使う
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  })

  afterEach(() => {
    vi.useRealTimers()
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' })
  })

  it('30秒たつまでは聞かない。30秒で、いちばん上の ID を since にして聞き、あれば知らせる', async () => {
    serveTimeline(postsDesc(3))
    const calls = serveHasNew()
    await openHome()
    await screen.findByText('投稿3')

    expect(calls).toHaveLength(0)
    waitInterval()

    expect(await screen.findByRole('button', { name: NOTICE })).toBeInTheDocument()
    expect(calls[0]?.get('since')).toBe('3')
    expect(calls[0]?.get('tab')).toBe('all')
  })

  it('「フォロー中」のタブでは tab=following で聞く（サーバーは、フォローした人の投稿だけを数える）', async () => {
    localStorage.setItem(TAB_STORAGE_KEY, 'following')
    serveTimeline(postsDesc(2))
    const calls = serveHasNew()
    await openHome()
    await screen.findByText('投稿2')

    waitInterval()

    expect(await screen.findByRole('button', { name: NOTICE })).toBeInTheDocument()
    expect(calls[0]?.get('tab')).toBe('following')
    expect(calls[0]?.get('since')).toBe('2')
  })

  it('お知らせは上の帯（タブの下）に出すので、下までスクロールしても見える', async () => {
    serveTimeline(postsDesc(1))
    serveHasNew()
    await openHome()
    await screen.findByText('投稿1')
    waitInterval()

    const notice = await screen.findByRole('button', { name: NOTICE })
    expect(notice.closest('header')).toHaveClass('sticky')
    expect(notice.parentElement).toHaveAttribute('aria-live', 'polite')
  })

  it('押すと、いちばん上へ戻り、最新を読み直して、お知らせを消す', async () => {
    const posts = postsDesc(2)
    const timelineCalls = serveTimeline(posts)
    const calls = serveHasNew(() => calls.length === 1)
    const user = await openHome()
    await screen.findByText('投稿2')
    waitInterval()
    const notice = await screen.findByRole('button', { name: NOTICE })

    posts.unshift(makePost(3))
    await user.click(notice)

    expect(scrollToMock).toHaveBeenCalledWith(0, 0)
    expect(await screen.findByText('投稿3')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: NOTICE })).toBeNull()
    expect(timelineCalls).toHaveLength(2)
    // 読み直したあとは、新しいいちばん上の ID で聞き直す
    waitInterval()
    await vi.waitFor(() => expect(calls).toHaveLength(2))
    expect(calls[1]?.get('since')).toBe('3')
  })

  it('押して読み直しに失敗したら、お知らせを残す（もう一度押せる）', async () => {
    serveTimeline(postsDesc(2))
    serveHasNew()
    const user = await openHome()
    await screen.findByText('投稿2')
    waitInterval()
    const notice = await screen.findByRole('button', { name: NOTICE })

    server.use(http.get('/api/timeline', () => HttpResponse.error()))
    await user.click(notice)

    expect(await screen.findByText('最新の投稿を読み込めませんでした')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: NOTICE })).toBeInTheDocument()
    expect(screen.getByText('投稿2')).toBeInTheDocument()
  })

  it('投稿がまだ1件もないときも since=0 で聞き、だれかが最初の投稿をしたら知らせる', async () => {
    serveTimeline([])
    let othersPosted = false
    const calls = serveHasNew(() => othersPosted)
    await openHome()
    await screen.findByText('まだ投稿がありません。最初の投稿をしてみましょう')

    waitInterval()
    await vi.waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0]?.get('since')).toBe('0')
    expect(screen.queryByRole('button', { name: NOTICE })).toBeNull()

    othersPosted = true
    waitInterval()
    expect(await screen.findByRole('button', { name: NOTICE })).toBeInTheDocument()
    expect(calls[1]?.get('since')).toBe('0')
  })

  it('見つけたら、読み直すまで聞くのをやめる', async () => {
    serveTimeline(postsDesc(1))
    const calls = serveHasNew()
    await openHome()
    await screen.findByText('投稿1')
    waitInterval()
    await screen.findByRole('button', { name: NOTICE })

    waitInterval()
    waitInterval()

    expect(calls).toHaveLength(1)
  })

  it('自分が投稿しても、since は読んだときのいちばん上のまま（間のほかの人の投稿を見落とさない）', async () => {
    serveTimeline(postsDesc(5))
    server.use(http.post('/api/posts', () => HttpResponse.json(ok(myPost(9)), { status: 201 })))
    const calls = serveHasNew(() => false)
    const user = await openHome()
    await screen.findByText('投稿5')

    await user.type(postInput(), 'こんにちは')
    await user.click(submitButton())
    await screen.findByText('投稿しました')
    waitInterval()

    await vi.waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0]?.get('since')).toBe('5')
  })

  it('画面が裏にある間は聞かない。戻ったら、すぐ1回聞く', async () => {
    serveTimeline(postsDesc(1))
    const calls = serveHasNew(() => false)
    await openHome()
    await screen.findByText('投稿1')

    setVisibility('hidden')
    waitInterval()
    waitInterval()
    expect(calls).toHaveLength(0)

    setVisibility('visible')
    await vi.waitFor(() => expect(calls).toHaveLength(1))
  })

  it('聞くのに失敗しても何も出さず、次の30秒でまた聞く', async () => {
    serveTimeline(postsDesc(1))
    const calls = serveHasNew(() => (calls.length === 1 ? 'error' : true))
    await openHome()
    await screen.findByText('投稿1')

    waitInterval()
    await vi.waitFor(() => expect(calls).toHaveLength(1))
    expect(screen.queryByRole('button', { name: NOTICE })).toBeNull()
    expect(screen.queryByText('通信に失敗しました。時間をおいてもう一度お試しください')).toBeNull()

    waitInterval()
    expect(await screen.findByRole('button', { name: NOTICE })).toBeInTheDocument()
  })

  it('読み込めなかったとき（since が分からない）は聞かない', async () => {
    server.use(http.get('/api/timeline', () => HttpResponse.error()))
    const calls = serveHasNew()
    await openHome()
    await screen.findByText('投稿を読み込めませんでした')

    waitInterval()

    expect(calls).toHaveLength(0)
  })

  it('他の人の新しい投稿は、知らせるだけで、一覧には自動で入れない（R-207）', async () => {
    const posts = postsDesc(1)
    serveTimeline(posts)
    serveHasNew()
    await openHome()
    await screen.findByText('投稿1')

    posts.unshift(makePost(2))
    waitInterval()
    await screen.findByRole('button', { name: NOTICE })

    expect(screen.queryByText('投稿2')).toBeNull()
  })
})
