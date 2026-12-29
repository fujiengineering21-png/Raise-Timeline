import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { delay, http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { refreshSession } from './api/client'
import { authResponse, emptyPage, fail, jiro, makePost, myPost, ok } from './test/fixtures'
import { refreshSucceeds } from './test/handlers'
import { renderApp } from './test/renderApp'
import { server } from './test/server'

const location = () => screen.getByTestId('location')

describe('住所の案内', () => {
  it('ログインしていない人がトップを開くと、ログイン画面へ移る（R-107）', async () => {
    renderApp('/')

    await screen.findByRole('heading', { name: 'ログイン' })
    expect(location()).toHaveTextContent('/login?next=%2F')
    // Cookie がないのは、ふつうの未ログイン。お知らせは出さない
    expect(screen.queryByText('通信に失敗しました。時間をおいてもう一度お試しください')).toBeNull()
  })

  it('Cookie が生きていれば、読み直してもログイン画面を出さずに入れる', async () => {
    server.use(refreshSucceeds)
    renderApp('/')

    expect(await screen.findByRole('heading', { name: 'ホーム' })).toBeInTheDocument()
    expect(screen.getByText('太郎')).toBeInTheDocument()
  })

  it('ログイン中に新規登録・ログインを開くと、トップへ移る（R-108）', async () => {
    server.use(refreshSucceeds)
    renderApp('/signup')

    await screen.findByRole('heading', { name: 'ホーム' })
    expect(location()).toHaveTextContent(/^\/$/)
  })

  it.each(['/posts/5?focus=comment', '/settings/profile', '/users/hanako/followers'])(
    'ログインしていない人が %s を直接開くと、開こうとした住所を next に入れてログイン画面へ移る（R-107）',
    async (path) => {
      renderApp(path)

      await screen.findByRole('heading', { name: 'ログイン' })
      expect(location()).toHaveTextContent(`/login?next=${encodeURIComponent(path)}`)
    },
  )

  it('ない住所はトップへ移す', async () => {
    renderApp('/nothing')

    await screen.findByRole('heading', { name: 'ログイン' })
  })

  it('開いたときにつながらなければ、お知らせを出してログイン画面にする', async () => {
    server.use(http.post('/api/auth/refresh', () => HttpResponse.error()))
    renderApp('/')

    expect(
      await screen.findByText('通信に失敗しました。時間をおいてもう一度お試しください'),
    ).toBeInTheDocument()
    await screen.findByRole('heading', { name: 'ログイン' })
  })

  it('開いたときにサーバーの不具合（500）なら、黙らずにお知らせを出す（M3）', async () => {
    server.use(
      http.post('/api/auth/refresh', () =>
        HttpResponse.json(fail('INTERNAL_ERROR', 'サーバーでエラーが起きました'), { status: 500 }),
      ),
    )
    renderApp('/')

    expect(
      await screen.findByText('通信に失敗しました。時間をおいてもう一度お試しください'),
    ).toBeInTheDocument()
    await screen.findByRole('heading', { name: 'ログイン' })
  })

  it('ほかのタブで別の人がログインしたら、その人の表示に切り替えて知らせる（M4）', async () => {
    let refreshes = 0
    server.use(
      http.post('/api/auth/refresh', () => {
        refreshes += 1
        // 1回目は太郎として開く。2回目は、ほかのタブで次郎がログインしたあとの Cookie
        return HttpResponse.json(
          ok(refreshes === 1 ? authResponse('access-taro') : authResponse('access-jiro', jiro)),
        )
      }),
      http.get('/api/timeline', ({ request }) =>
        request.headers.get('Authorization') === 'Bearer access-jiro'
          ? HttpResponse.json(ok(emptyPage))
          : HttpResponse.json(fail('TOKEN_INVALID', '期限切れ'), { status: 401 }),
      ),
    )
    renderApp('/')

    expect(
      await screen.findByText(
        'ほかの画面で別のアカウントにログインしたため、表示を切り替えました。もう一度操作してください',
      ),
    ).toBeInTheDocument()
    expect(await screen.findByText('次郎')).toBeInTheDocument()
    expect(screen.queryByText('太郎')).toBeNull()
    expect(location()).toHaveTextContent(/^\/$/)
  })

  // 2026-12-27 の点検（A）：切り替わっても画面が作り直されず、前の人の下書きと「…」が残っていた。
  // そのまま「投稿する」を押すと、前の人の下書きが、新しい人の名前で投稿されてしまう
  it('別の人に切り替わったら、前の人の下書き・一覧・「…」を残さない', async () => {
    let refreshes = 0
    let posted = false
    server.use(
      http.post('/api/auth/refresh', () => {
        refreshes += 1
        return HttpResponse.json(
          ok(refreshes === 1 ? authResponse('access-taro') : authResponse('access-jiro', jiro)),
        )
      }),
      // 太郎には自分の投稿として、次郎には他の人の投稿として返す
      http.get('/api/timeline', ({ request }) =>
        HttpResponse.json(
          ok({
            items: [
              request.headers.get('Authorization') === 'Bearer access-jiro'
                ? makePost(1, { body: '次郎が見る一覧' })
                : myPost(1, { body: '太郎が見る一覧' }),
            ],
            nextCursor: null,
          }),
        ),
      ),
      http.post('/api/posts', () => {
        posted = true
        return HttpResponse.json(ok(myPost(2)), { status: 201 })
      }),
    )
    const user = userEvent.setup()
    renderApp('/')
    const card = await screen.findByRole('article')
    expect(within(card).getByRole('button', { name: 'メニュー' })).toBeInTheDocument()
    await user.type(screen.getByRole('textbox', { name: 'いまどうしてる？' }), '太郎の下書き')

    // 裏の出し直し（30秒ごとの確認などで起きる）で、ほかのタブでログインした次郎に替わる
    await act(async () => {
      await refreshSession()
    })

    expect(await screen.findByText('次郎が見る一覧')).toBeInTheDocument()
    expect(screen.queryByText('太郎が見る一覧')).toBeNull()
    expect(screen.queryByRole('button', { name: 'メニュー' })).toBeNull()
    expect(screen.getByRole('textbox', { name: 'いまどうしてる？' })).toHaveValue('')
    expect(posted).toBe(false)
  })

  it('使っている途中で出し直しもできなくなったら、案内つきでログイン画面へ移る', async () => {
    let refreshes = 0
    server.use(
      http.post('/api/auth/refresh', () => {
        refreshes += 1
        return refreshes === 1
          ? HttpResponse.json(ok(authResponse('access-1')))
          : HttpResponse.json(fail('REFRESH_INVALID', '期限切れ'), { status: 401 })
      }),
      http.get('/api/timeline', () =>
        HttpResponse.json(fail('TOKEN_INVALID', '期限切れ'), { status: 401 }),
      ),
    )
    renderApp('/')

    expect(
      await screen.findByText('ログインの期限が切れました。もう一度ログインしてください'),
    ).toBeInTheDocument()
    expect(location()).toHaveTextContent('/login?next=%2F&expired=1')
  })
})

describe('ログアウト', () => {
  it('ログアウトすると、券を止めてログイン画面へ移る（確認は出さない）', async () => {
    let loggedOut = false
    server.use(
      refreshSucceeds,
      http.post('/api/auth/logout', () => {
        loggedOut = true
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const user = userEvent.setup()
    renderApp('/')
    await screen.findByRole('heading', { name: 'ホーム' })

    await user.click(screen.getByRole('button', { name: 'ログアウト' }))

    await screen.findByRole('heading', { name: 'ログイン' })
    expect(loggedOut).toBe(true)
    expect(location()).toHaveTextContent(/^\/login$/)
  })

  it('ログアウトが届かなければ、ログインのまま知らせて、もう一度押せるようにする', async () => {
    server.use(
      refreshSucceeds,
      http.get('/api/timeline', () => HttpResponse.json(ok(emptyPage))),
      http.post('/api/auth/logout', () => HttpResponse.error()),
    )
    const user = userEvent.setup()
    renderApp('/')
    await screen.findByRole('heading', { name: 'ホーム' })

    await user.click(screen.getByRole('button', { name: 'ログアウト' }))

    expect(
      await screen.findByText('ログアウトできませんでした。時間をおいてもう一度お試しください'),
    ).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'ホーム' })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'ログアウト' })).toBeEnabled())
    expect(location()).toHaveTextContent(/^\/$/)
  })

  it('裏で出し直している途中なら、終わるのを待ってからログアウトを送る', async () => {
    const order: string[] = []
    let refreshes = 0
    server.use(
      http.post('/api/auth/refresh', async () => {
        refreshes += 1
        if (refreshes > 1) {
          await delay(100)
          order.push('refresh-done')
        }
        return HttpResponse.json(ok(authResponse(`access-${refreshes}`)))
      }),
      // 1回目のタイムラインは期限切れにして、裏の出し直しを起こす
      http.get('/api/timeline', ({ request }) =>
        request.headers.get('Authorization') === 'Bearer access-1'
          ? HttpResponse.json(fail('TOKEN_INVALID', '期限切れ'), { status: 401 })
          : HttpResponse.json(ok(emptyPage)),
      ),
      http.post('/api/auth/logout', () => {
        order.push('logout')
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const user = userEvent.setup()
    renderApp('/')
    await screen.findByRole('heading', { name: 'ホーム' })
    await waitFor(() => expect(refreshes).toBe(2))

    await user.click(screen.getByRole('button', { name: 'ログアウト' }))

    await screen.findByRole('heading', { name: 'ログイン' })
    expect(order).toEqual(['refresh-done', 'logout'])
  })
})
