import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { ok } from '../../test/fixtures'
import { makeGate } from '../../test/gate'
import { refreshSucceeds } from '../../test/handlers'
import { intersectAll } from '../../test/intersection'
import { makeProfile, makeRow, serveProfiles, serveUserPosts } from '../../test/profile'
import { renderApp, renderBrowserApp } from '../../test/renderApp'
import { serveSearch } from '../../test/search'
import { server } from '../../test/server'

// S-10 ユーザー検索画面（08 の R-801〜R-809。画面設計 3.11。見本の search.js）

const FIRST_MESSAGE = 'ユーザーIDか名前を入れて検索してください'
const location = () => screen.getByTestId('location')
const box = () => screen.getByRole('searchbox', { name: 'ユーザーを検索' })
const rows = () => screen.queryAllByRole('article')

/** ログインした状態で path を開き、検索の入力欄が出るまで待つ */
async function openSearch(path = '/search') {
  server.use(refreshSucceeds)
  const user = userEvent.setup()
  renderApp(path)
  await screen.findByRole('searchbox', { name: 'ユーザーを検索' }, { timeout: 5000 })
  return user
}

/** 入力欄に言葉を入れて Enter を押す */
async function search(user: ReturnType<typeof userEvent.setup>, word: string) {
  await user.clear(box())
  await user.click(box())
  await user.paste(word)
  await user.keyboard('{Enter}')
}

describe('S-10 検索：開く（R-801）', () => {
  it('メニューの「検索」で開く。入力欄に選択を置き、ページ名は「検索」、最初の案内を出す', async () => {
    server.use(refreshSucceeds)
    const user = userEvent.setup()
    renderApp('/')
    await screen.findByRole('heading', { name: 'ホーム', level: 1 }, { timeout: 5000 })

    const nav = screen.getByRole('navigation', { name: 'メニュー' })
    await user.click(within(nav).getByRole('link', { name: '検索' }))

    await waitFor(() => expect(location()).toHaveTextContent(/^\/search$/))
    expect(within(nav).getByRole('link', { name: '検索' })).toHaveAttribute('aria-current', 'page')
    expect(box()).toHaveFocus()
    expect(screen.getByText(FIRST_MESSAGE)).toBeInTheDocument()
    expect(document.title).toBe('検索 / Raise Timeline')
  })
})

describe('S-10 検索：探す（R-803・R-806・R-808）', () => {
  it('入力しただけでは探さない。Enter で探し、言葉を住所に入れる。行の中身と、自分の行', async () => {
    const calls = serveSearch([makeRow(7), makeRow(8, { isMe: true })])
    const user = await openSearch()

    await user.type(box(), 'taro')
    expect(calls).toHaveLength(0)
    await user.keyboard('{Enter}')

    await waitFor(() => expect(location()).toHaveTextContent('/search?q=taro'))
    const first = await screen.findByRole('article', { name: '利用者7（@user7）' })
    expect(within(first).getByText('自己紹介7')).toBeInTheDocument()
    expect(within(first).queryByText(/2行目/)).toBeNull()
    expect(within(first).getByRole('button', { name: 'フォローする' })).toBeInTheDocument()
    const mine = screen.getByRole('article', { name: '利用者8（@user8）' })
    expect(within(mine).queryByRole('button')).toBeNull()
    expect(calls.map((params) => [params.get('q'), params.get('offset')])).toEqual([['taro', '0']])
    expect(box()).toHaveValue('taro')
    expect(screen.queryByText(FIRST_MESSAGE)).toBeNull()
    expect(document.title).toBe('「taro」の検索結果 / Raise Timeline')
  })

  it('虫めがねのボタンでも探す。前後の空白は住所に入れない', async () => {
    const calls = serveSearch([makeRow(7)])
    const user = await openSearch()

    await user.type(box(), '\u3000 jiro  ')
    await user.click(screen.getByRole('button', { name: '検索する' }))

    await waitFor(() => expect(location()).toHaveTextContent('/search?q=jiro'))
    expect(await screen.findByRole('article', { name: '利用者7（@user7）' })).toBeInTheDocument()
    expect(calls[0]?.get('q')).toBe('jiro')
  })

  it('1人も見つからなければ、@ を取った言葉で『〇〇』に一致するユーザーは見つかりませんでした', async () => {
    const calls = serveSearch([])
    const user = await openSearch()

    await search(user, '@nobody')

    expect(
      await screen.findByText('『nobody』に一致するユーザーは見つかりませんでした'),
    ).toBeInTheDocument()
    expect(calls[0]?.get('q')).toBe('@nobody')
    expect(document.title).toBe('「@nobody」の検索結果 / Raise Timeline')
  })

  it('20人ずつ読み、下まで来たら続きを読む。終わりに文は出さない（R-807）', async () => {
    const list = Array.from({ length: 25 }, (_, index) => makeRow(index + 1))
    const calls = serveSearch(list)
    const user = await openSearch()

    await search(user, 'user')
    await screen.findByRole('article', { name: '利用者1（@user1）' })
    expect(rows()).toHaveLength(20)

    act(() => intersectAll())
    await waitFor(() => expect(rows()).toHaveLength(25))
    expect(calls.map((params) => params.get('offset'))).toEqual(['0', '20'])
    expect(screen.queryByText(/これ以上/)).toBeNull()
  })

  it('続きを読む間に並びがずれても、同じ人を2回出さない', async () => {
    let call = 0
    const list = Array.from({ length: 25 }, (_, index) => makeRow(index + 1))
    // 2回目は1人ずれて、20人目がもう一度来る
    serveSearch(() => (call++ === 0 ? list : [makeRow(0), ...list]))
    const user = await openSearch()

    await search(user, 'user')
    await screen.findByRole('article', { name: '利用者20（@user20）' })
    act(() => intersectAll())

    await waitFor(() => expect(rows()).toHaveLength(25))
    expect(screen.getAllByRole('article', { name: '利用者20（@user20）' })).toHaveLength(1)
  })

  it('同じ言葉でもう一度押すと、探し直す（見本と同じ）', async () => {
    let answer = [makeRow(7)]
    const calls = serveSearch(() => answer)
    const user = await openSearch()
    await search(user, 'user')
    await screen.findByRole('article', { name: '利用者7（@user7）' })

    answer = [makeRow(9)]
    await user.click(screen.getByRole('button', { name: '検索する' }))

    expect(await screen.findByRole('article', { name: '利用者9（@user9）' })).toBeInTheDocument()
    expect(calls).toHaveLength(2)
    expect(location()).toHaveTextContent('/search?q=user')
  })

  it('読み込み中に同じ言葉でもう一度押しても、探し直さない（押しすぎで何度も読みに行かない）', async () => {
    const gate = makeGate()
    const calls = serveSearch([makeRow(7)], 20, () => gate.wait)
    const user = await openSearch()
    await search(user, 'user')
    await waitFor(() => expect(calls).toHaveLength(1))

    // 入力欄で Enter と、虫めがねのボタンの両方を試す
    await user.click(box())
    await user.keyboard('{Enter}')
    await user.click(screen.getByRole('button', { name: '検索する' }))
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)))
    expect(calls).toHaveLength(1)

    gate.open()
    expect(await screen.findByRole('article', { name: '利用者7（@user7）' })).toBeInTheDocument()
    expect(calls).toHaveLength(1)
  })

  it('続きを読み込み中に同じ言葉で押しても、探し直さない', async () => {
    const gate = makeGate()
    const list = Array.from({ length: 25 }, (_, index) => makeRow(index + 1))
    const calls = serveSearch(list, 20, (params) =>
      params.get('offset') === '20' ? gate.wait : undefined,
    )
    const user = await openSearch()
    await search(user, 'user')
    await screen.findByRole('article', { name: '利用者1（@user1）' })
    act(() => intersectAll())
    await waitFor(() => expect(calls).toHaveLength(2))

    await user.click(box())
    await user.keyboard('{Enter}')
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)))
    expect(calls.map((params) => params.get('offset'))).toEqual(['0', '20'])

    gate.open()
    await waitFor(() => expect(rows()).toHaveLength(25))
    expect(calls).toHaveLength(2)
  })

  it('読み込み中でも、違う言葉なら待たずにすぐ探す', async () => {
    const gate = makeGate()
    const calls = serveSearch(
      (q) => (q === 'user' ? [makeRow(7)] : [makeRow(8)]),
      20,
      (params) => (params.get('q') === 'user' ? gate.wait : undefined),
    )
    const user = await openSearch()
    await search(user, 'user')
    await waitFor(() => expect(calls).toHaveLength(1))

    await search(user, 'taro')

    await waitFor(() => expect(location()).toHaveTextContent('/search?q=taro'))
    expect(await screen.findByRole('article', { name: '利用者8（@user8）' })).toBeInTheDocument()
    expect(calls.map((params) => params.get('q'))).toEqual(['user', 'taro'])
    gate.open()
  })

  it('空白だけ・@ だけなら探さず、最初の案内のまま', async () => {
    const calls = serveSearch([makeRow(7)])
    const user = await openSearch()

    await search(user, '\u3000 ')
    expect(location()).toHaveTextContent(/^\/search$/)
    await search(user, ' @ ')

    await waitFor(() => expect(location()).toHaveTextContent('/search?q=%40'))
    expect(screen.getByText(FIRST_MESSAGE)).toBeInTheDocument()
    expect(calls).toHaveLength(0)
  })

  it('結果のあとで言葉を消して探すと、最初の画面に戻る（入力欄に選択を置く）', async () => {
    serveSearch([makeRow(7)])
    const user = await openSearch()
    await search(user, 'user')
    await screen.findByRole('article', { name: '利用者7（@user7）' })

    await user.clear(box())
    await user.keyboard('{Enter}')

    await waitFor(() => expect(location()).toHaveTextContent(/^\/search$/))
    expect(screen.getByText(FIRST_MESSAGE)).toBeInTheDocument()
    expect(rows()).toHaveLength(0)
    expect(box()).toHaveFocus()
    expect(document.title).toBe('検索 / Raise Timeline')
  })

  it('住所に言葉があれば、開いたときに探す。入力欄には言葉を入れておく', async () => {
    const calls = serveSearch([makeRow(7)])
    await openSearch('/search?q=%E5%A4%AA')

    expect(await screen.findByRole('article', { name: '利用者7（@user7）' })).toBeInTheDocument()
    expect(box()).toHaveValue('太')
    expect(box()).not.toHaveFocus()
    expect(calls[0]?.get('q')).toBe('太')
  })
})

describe('S-10 検索：長すぎる言葉（08 の5章・6章）', () => {
  it('51字なら、入力欄の下に「50字以内で入力してください」。探さず、言葉も消さない', async () => {
    const calls = serveSearch([makeRow(7)])
    const user = await openSearch()
    const word = 'あ'.repeat(51)

    await search(user, word)

    expect(await screen.findByRole('alert')).toHaveTextContent('50字以内で入力してください')
    expect(box()).toHaveValue(word)
    expect(box()).toHaveAttribute('aria-invalid', 'true')
    expect(box()).toHaveAccessibleDescription('50字以内で入力してください')
    expect(location()).toHaveTextContent(/^\/search$/)
    expect(calls).toHaveLength(0)
  })

  it('直して探すと、エラーの文は消える。先頭の @ は字数に数えない', async () => {
    const calls = serveSearch([makeRow(7)])
    const user = await openSearch()
    await search(user, 'a'.repeat(51))
    await screen.findByRole('alert')

    await search(user, `@${'a'.repeat(50)}`)

    expect(await screen.findByRole('article', { name: '利用者7（@user7）' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(box()).toHaveAttribute('aria-invalid', 'false')
    expect(calls).toHaveLength(1)
  })

  it('住所の言葉が長すぎれば、知らせて、探さない', async () => {
    const calls = serveSearch([makeRow(7)])
    await openSearch(`/search?q=${'a'.repeat(51)}`)

    expect(await screen.findByRole('alert')).toHaveTextContent('50字以内で入力してください')
    expect(rows()).toHaveLength(0)
    expect(screen.queryByText(FIRST_MESSAGE)).toBeNull()
    expect(calls).toHaveLength(0)
  })
})

describe('S-10 検索：失敗したとき（08 の6章）', () => {
  it('探せなければ「検索できませんでした…」と「もう一度検索する」。押すと探し直す。言葉は消さない', async () => {
    let fails = true
    serveSearch(() => (fails ? 'error' : [makeRow(7)]))
    const user = await openSearch()

    await search(user, 'user')
    expect(
      await screen.findByText('検索できませんでした。もう一度お試しください'),
    ).toBeInTheDocument()
    expect(box()).toHaveValue('user')

    fails = false
    await user.click(screen.getByRole('button', { name: 'もう一度検索する' }))
    expect(await screen.findByRole('article', { name: '利用者7（@user7）' })).toBeInTheDocument()
  })

  it('続きが読めなければ「続きを読み込めませんでした」。もう一度読み込める', async () => {
    let call = 0
    const list = Array.from({ length: 25 }, (_, index) => makeRow(index + 1))
    serveSearch(() => (call++ === 1 ? 'error' : list))
    const user = await openSearch()
    await search(user, 'user')
    await screen.findByRole('article', { name: '利用者1（@user1）' })

    act(() => intersectAll())
    expect(await screen.findByText('続きを読み込めませんでした')).toBeInTheDocument()
    expect(rows()).toHaveLength(20)

    await user.click(screen.getByRole('button', { name: 'もう一度読み込む' }))
    await waitFor(() => expect(rows()).toHaveLength(25))
  })

  it('押しすぎ（429）なら「少し時間をおいてお試しください」', async () => {
    serveSearch('tooMany')
    const user = await openSearch()

    await search(user, 'user')

    expect(await screen.findByText('少し時間をおいてお試しください')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'もう一度検索する' })).toBeInTheDocument()
  })
})

describe('S-10 検索：結果から（R-809・AC-807〜809）', () => {
  function serveUser7() {
    serveProfiles({
      user7: makeProfile({
        user: { ...makeProfile().user, id: 7, handle: 'user7', displayName: '利用者7' },
      }),
    })
    serveUserPosts([])
  }

  it('行を押すとプロフィールへ移る。「戻る」で戻ると、同じ言葉の結果が出る', async () => {
    serveSearch([makeRow(7)])
    serveUser7()
    const user = await openSearch()
    await search(user, 'user')
    const row = await screen.findByRole('article', { name: '利用者7（@user7）' })

    await user.click(within(row).getByText('自己紹介7'))
    await screen.findByRole('heading', { name: '利用者7', level: 1 })
    expect(location()).toHaveTextContent('/users/user7')
    await user.click(screen.getByRole('button', { name: '戻る' }))

    await waitFor(() => expect(location()).toHaveTextContent('/search?q=user'))
    expect(await screen.findByRole('article', { name: '利用者7（@user7）' })).toBeInTheDocument()
    expect(box()).toHaveValue('user')
  })

  it('ボタンでフォローでき、行は移らない。行のボタンは「フォロー中」になる', async () => {
    serveSearch([makeRow(7)])
    const follows: string[] = []
    server.use(
      http.post('/api/users/user7/follow', () => {
        follows.push('POST')
        return HttpResponse.json(ok({ following: true, followerCount: 1 }))
      }),
    )
    const user = await openSearch()
    await search(user, 'user')
    const row = await screen.findByRole('article', { name: '利用者7（@user7）' })

    await user.click(within(row).getByRole('button', { name: 'フォローする' }))

    expect(await within(row).findByRole('button', { name: 'フォロー中' })).toBeInTheDocument()
    expect(follows).toEqual(['POST'])
    expect(location()).toHaveTextContent('/search?q=user')
  })

  it('ブラウザの「戻る」で前の言葉に戻ると、その言葉の結果と入力欄になる', async () => {
    serveSearch((q) => (q === 'taro' ? [makeRow(7)] : [makeRow(9)]))
    server.use(refreshSucceeds)
    const user = userEvent.setup()
    renderBrowserApp('/search')
    await screen.findByRole('searchbox', { name: 'ユーザーを検索' }, { timeout: 5000 })
    await search(user, 'taro')
    await screen.findByRole('article', { name: '利用者7（@user7）' })
    await search(user, 'jiro')
    await screen.findByRole('article', { name: '利用者9（@user9）' })

    act(() => window.history.back())

    await waitFor(() => expect(location()).toHaveTextContent('/search?q=taro'))
    expect(await screen.findByRole('article', { name: '利用者7（@user7）' })).toBeInTheDocument()
    expect(box()).toHaveValue('taro')
  })
})

describe('「ユーザーを探す」から開く', () => {
  it('タイムラインの「フォロー中」が空のときの「ユーザーを探す」で、検索へ移る', async () => {
    server.use(
      refreshSucceeds,
      http.get('/api/timeline', () => HttpResponse.json(ok({ items: [], nextCursor: null }))),
    )
    const user = userEvent.setup()
    renderApp('/')
    await screen.findByRole('heading', { name: 'ホーム', level: 1 }, { timeout: 5000 })
    await user.click(screen.getByRole('tab', { name: 'フォロー中' }))

    await user.click(await screen.findByRole('link', { name: 'ユーザーを探す' }))

    await waitFor(() => expect(location()).toHaveTextContent(/^\/search$/))
    expect(box()).toHaveFocus()
  })
})
