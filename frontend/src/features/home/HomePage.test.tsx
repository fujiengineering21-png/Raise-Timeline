import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { emptyPage, makePost, myPost, ok } from '../../test/fixtures'
import { intersectAll } from '../../test/intersection'
import { openHome, postInput, postsDesc, serveTimeline } from '../../test/timeline'
import { scrollToMock } from '../../test/scroll'
import { server } from '../../test/server'
import { TAB_STORAGE_KEY } from '../timeline/tabStorage'

const articles = () => screen.queryAllByRole('article')

/** 下までスクロールして、続きが出るのを待つ */
async function scrollToBottom(expectedCount: number) {
  act(() => intersectAll())
  await waitFor(() => expect(articles()).toHaveLength(expectedCount))
}

describe('S-03 タイムライン：一覧', () => {
  it('ホームの名前で開き、最初は読み込み中の形を出してから、新しい順に20件出す（R-204）', async () => {
    const calls = serveTimeline(postsDesc(25))
    await openHome()

    expect(document.title).toBe('ホーム / Raise Timeline')
    expect(await screen.findByText('投稿25')).toBeInTheDocument()
    expect(articles()).toHaveLength(20)
    expect(articles()[0]).toHaveTextContent('投稿25')
    expect(calls[0]?.get('tab')).toBe('all')
    expect(calls[0]?.has('cursor')).toBe(false)
  })

  it('AC-205：45件なら、スクロールで 20・20・5件と出て、最後に「これ以上の投稿はありません」', async () => {
    const calls = serveTimeline(postsDesc(45))
    await openHome()
    await screen.findByText('投稿45')
    expect(screen.queryByText('これ以上の投稿はありません')).toBeNull()

    await scrollToBottom(40)
    expect(calls[1]?.get('cursor')).toBe('26')
    await scrollToBottom(45)
    expect(calls[2]?.get('cursor')).toBe('6')

    expect(screen.getByText('これ以上の投稿はありません')).toBeInTheDocument()
    expect(calls).toHaveLength(3)
  })

  it('AC-206：続きに同じ投稿が来ても、2回は出さない', async () => {
    let call = 0
    server.use(
      http.get('/api/timeline', () => {
        call += 1
        return HttpResponse.json(
          ok(
            call === 1
              ? { items: postsDesc(3), nextCursor: 1 }
              : { items: [makePost(1), makePost(0)], nextCursor: null },
          ),
        )
      }),
    )
    await openHome()
    await screen.findByText('投稿3')

    await scrollToBottom(4)
    expect(screen.getAllByText('投稿1')).toHaveLength(1)
  })

  it('最初の20件が読めなければ、文と「もう一度読み込む」を出し、押すと読み直す', async () => {
    let fail = true
    server.use(
      http.get('/api/timeline', () =>
        fail
          ? HttpResponse.error()
          : HttpResponse.json(ok({ items: postsDesc(2), nextCursor: null })),
      ),
    )
    const user = await openHome()

    expect(await screen.findByText('投稿を読み込めませんでした')).toBeInTheDocument()
    fail = false
    await user.click(screen.getByRole('button', { name: 'もう一度読み込む' }))

    expect(await screen.findByText('投稿2')).toBeInTheDocument()
  })

  it('続きが読めなければ、いちばん下に文を出し、読んだ投稿は消さない', async () => {
    let call = 0
    server.use(
      http.get('/api/timeline', () => {
        call += 1
        if (call === 2) {
          return HttpResponse.json({}, { status: 500 })
        }
        return HttpResponse.json(
          ok(
            call === 1
              ? { items: postsDesc(20, (id) => makePost(id + 1)), nextCursor: 2 }
              : { items: [makePost(1)], nextCursor: null },
          ),
        )
      }),
    )
    const user = await openHome()
    await screen.findByText('投稿21')

    act(() => intersectAll())
    expect(await screen.findByText('続きを読み込めませんでした')).toBeInTheDocument()
    expect(articles()).toHaveLength(20)

    await user.click(screen.getByRole('button', { name: 'もう一度読み込む' }))
    expect(await screen.findByText('投稿1')).toBeInTheDocument()
    expect(articles()).toHaveLength(21)
  })

  it('「すべて」が空なら、最初の投稿をすすめる', async () => {
    await openHome()

    expect(
      await screen.findByText('まだ投稿がありません。最初の投稿をしてみましょう'),
    ).toBeInTheDocument()
    expect(screen.queryByText('これ以上の投稿はありません')).toBeNull()
  })
})

describe('S-03 タイムライン：タブ', () => {
  it('「フォロー中」を押すと、そのタブを読み、空なら案内と押せない「ユーザーを探す」を出す', async () => {
    const calls = serveTimeline([])
    const user = await openHome()
    await screen.findByText('まだ投稿がありません。最初の投稿をしてみましょう')

    await user.click(screen.getByRole('tab', { name: 'フォロー中' }))

    expect(await screen.findByText('フォローした人の投稿がここに出ます')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'ユーザーを探す' })).toHaveAttribute(
      'aria-disabled',
      'true',
    )
    expect(screen.getByRole('tab', { name: 'フォロー中' })).toHaveAttribute('aria-selected', 'true')
    expect(calls.at(-1)?.get('tab')).toBe('following')
    expect(localStorage.getItem(TAB_STORAGE_KEY)).toBe('following')
  })

  it('AC-210：開き直すと、最後に見ていたタブが開く', async () => {
    localStorage.setItem(TAB_STORAGE_KEY, 'following')
    const calls = serveTimeline([])
    await openHome()

    await screen.findByText('フォローした人の投稿がここに出ます')
    expect(screen.getByRole('tab', { name: 'フォロー中' })).toHaveAttribute('aria-selected', 'true')
    expect(calls[0]?.get('tab')).toBe('following')
  })

  it('同じタブを押し直すと、最新を読み直す（R-207）', async () => {
    const posts = postsDesc(2)
    const calls = serveTimeline(posts)
    const user = await openHome()
    await screen.findByText('投稿2')

    posts.unshift(makePost(3))
    await user.click(screen.getByRole('tab', { name: 'すべて' }))

    expect(await screen.findByText('投稿3')).toBeInTheDocument()
    expect(calls).toHaveLength(2)
    expect(scrollToMock).toHaveBeenCalledWith(0, 0)
  })

  it('スマホで、いちばん上から下に引っぱって離すと、最新を読み直す（R-207）', async () => {
    const posts = postsDesc(1)
    serveTimeline(posts)
    await openHome()
    await screen.findByText('投稿1')
    posts.unshift(makePost(2))

    fireEvent.touchStart(window, { touches: [{ clientY: 100 }] })
    fireEvent.touchMove(window, { touches: [{ clientY: 140 }] })
    expect(screen.getByText('下に引っぱると最新を読み込みます')).toBeInTheDocument()
    fireEvent.touchMove(window, { touches: [{ clientY: 200 }] })
    expect(screen.getByText('離すと最新を読み込みます')).toBeInTheDocument()
    fireEvent.touchEnd(window)

    expect(await screen.findByText('投稿2')).toBeInTheDocument()
  })

  it('少しだけ引っぱって離したときは、読み直さない', async () => {
    const calls = serveTimeline(postsDesc(1))
    await openHome()
    await screen.findByText('投稿1')

    fireEvent.touchStart(window, { touches: [{ clientY: 100 }] })
    fireEvent.touchMove(window, { touches: [{ clientY: 130 }] })
    fireEvent.touchEnd(window)

    expect(screen.queryByText('下に引っぱると最新を読み込みます')).toBeNull()
    expect(calls).toHaveLength(1)
  })
})

describe('S-03 タイムライン：投稿の見せ方（R-208・R-305）', () => {
  it('表示名・@ID・時間・本文・数を出し、時間の上には日時を全部出す', async () => {
    // 去年より前の日付にする（今日の日付で見せ方が変わらないように）
    serveTimeline([
      makePost(1, {
        likeCount: 12_345,
        commentCount: 3,
        likedByMe: true,
        createdAt: '2020-12-24T00:00:00Z',
      }),
    ])
    await openHome()

    const card = await screen.findByRole('article', { name: '次郎さんの投稿' })
    expect(within(card).getByText('@jiro')).toBeInTheDocument()
    expect(within(card).getByText('2020年12月24日')).toHaveAttribute(
      'title',
      '2020年12月24日 09:00',
    )
    // 吹き出しは、詳細のコメントの入力欄へのリンク（R-502）
    expect(within(card).getByRole('link', { name: 'コメント 3件' })).toHaveAttribute(
      'href',
      '/posts/1?focus=comment',
    )
    expect(within(card).getByRole('link', { name: 'コメント 3件' })).toHaveTextContent('3')
    // 自分が押したいいねは、押された状態で出す（R-401）
    const like = within(card).getByRole('button', { name: 'いいね 12345件' })
    expect(like).toHaveTextContent('1.2万')
    expect(like).toHaveAttribute('aria-pressed', 'true')
    // 他の人の投稿には「…」メニューを出さない（R-312）
    expect(within(card).queryByRole('button', { name: 'メニュー' })).toBeNull()
  })

  it('編集した投稿には「編集済み」を出す', async () => {
    serveTimeline([makePost(1, { editedAt: '2026-12-24T01:00:00Z' })])
    await openHome()

    expect(await screen.findByText('· 編集済み')).toBeInTheDocument()
  })

  it('https:// だけを新しいタブで開くリンクにし、http:// と <script> は文字のまま出す', async () => {
    serveTimeline([
      makePost(1, {
        body: '見て https://example.com/a?b=1 と http://example.com と <script>alert(1)</script>',
      }),
    ])
    await openHome()

    const link = await screen.findByRole('link', { name: 'https://example.com/a?b=1' })
    expect(link).toHaveAttribute('href', 'https://example.com/a?b=1')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    expect(screen.queryByRole('link', { name: 'http://example.com' })).toBeNull()
    expect(screen.getByText(/<script>alert\(1\)<\/script>/)).toBeInTheDocument()
    expect(document.querySelector('script')).toBeNull()
  })

  it('画像があれば出す（画像の回で使う）', async () => {
    serveTimeline([makePost(1, { imageUrl: 'https://img.example.com/1.jpg' })])
    await openHome()

    expect(await screen.findByRole('img', { name: '次郎さんの投稿画像' })).toHaveAttribute(
      'src',
      'https://img.example.com/1.jpg',
    )
  })

  it('自分の投稿にだけ「…」メニューを出す', async () => {
    serveTimeline([myPost(2), makePost(1)])
    await openHome()

    const mine = await screen.findByRole('article', { name: '太郎さんの投稿' })
    expect(within(mine).getByRole('button', { name: 'メニュー' })).toBeInTheDocument()
    expect(
      within(screen.getByRole('article', { name: '次郎さんの投稿' })).queryByRole('button', {
        name: 'メニュー',
      }),
    ).toBeNull()
  })
})

describe('画面の枠（画面設計 3.1）', () => {
  it('メニューに、自分の表示名と @ID を出す。検索は押せない。プロフィールは自分の画面へ', async () => {
    serveTimeline([])
    await openHome()

    const nav = screen.getByRole('navigation', { name: 'メニュー' })
    expect(within(nav).getByText('太郎')).toBeInTheDocument()
    expect(within(nav).getByText('@taro')).toBeInTheDocument()
    expect(within(nav).getByRole('link', { name: 'ホーム' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(within(nav).getByRole('link', { name: '検索' })).toHaveAttribute('aria-disabled', 'true')
    expect(within(nav).getByRole('link', { name: 'プロフィール' })).toHaveAttribute(
      'href',
      '/users/taro',
    )
  })

  it('「投稿する」を押すと、入力欄へ移る（R-301）。スマホの丸いボタンも同じ', async () => {
    server.use(http.get('/api/timeline', () => HttpResponse.json(ok(emptyPage))))
    const user = await openHome()
    const input = postInput()
    const nav = screen.getByRole('navigation', { name: 'メニュー' })
    const navButton = within(nav).getByRole('button', { name: '投稿する' })
    const fab = screen.getByText('＋')
    await user.click(navButton)
    expect(input).toHaveFocus()

    input.blur()
    await user.click(fab)
    expect(input).toHaveFocus()
  })
})
