import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { fail, ok } from '../../test/fixtures'
import { refreshSucceeds } from '../../test/handlers'
import { intersectAll } from '../../test/intersection'
import {
  makeProfile,
  makeRow,
  openPage,
  serveFollowList,
  serveProfiles,
  serveUserPosts,
} from '../../test/profile'
import { renderApp, renderBrowserApp } from '../../test/renderApp'
import { server } from '../../test/server'

// S-09 フォロー・フォロワー一覧画面（07 の R-709。画面設計 3.10）

const location = () => screen.getByTestId('location')
const rows = () => screen.queryAllByRole('article')

describe('S-09 一覧：中身', () => {
  it('上に名前と @ID、タブ、行（アイコン・名前・@ID・自己紹介の1行目・ボタン）を出す', async () => {
    serveProfiles({ jiro: makeProfile() })
    serveFollowList('following', [makeRow(7, { isFollowing: true }), makeRow(6)])
    await openPage('/users/jiro/following', '次郎')

    expect(screen.getByText('@jiro', { selector: 'header p' })).toBeInTheDocument()
    const tabs = screen.getByRole('navigation', { name: '一覧の種類' })
    expect(within(tabs).getByRole('link', { name: 'フォロー中' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(within(tabs).getByRole('link', { name: 'フォロワー' })).toHaveAttribute(
      'href',
      '/users/jiro/followers',
    )
    const first = await screen.findByRole('article', { name: '利用者7（@user7）' })
    expect(within(first).getByText('自己紹介7')).toBeInTheDocument()
    expect(within(first).queryByText(/2行目/)).toBeNull()
    expect(within(first).getByRole('button', { name: 'フォロー中' })).toBeInTheDocument()
    expect(rows().map((row) => row.getAttribute('aria-label'))).toEqual([
      '利用者7（@user7）',
      '利用者6（@user6）',
    ])
    expect(document.title).toBe('フォロー中 / Raise Timeline')
  })

  it('タブで、フォロワーの一覧に替わる（住所も替わる）', async () => {
    serveProfiles({ jiro: makeProfile() })
    serveFollowList('following', [makeRow(7)])
    serveFollowList('followers', [makeRow(8)])
    const user = await openPage('/users/jiro/following', '次郎')
    await screen.findByRole('article', { name: '利用者7（@user7）' })

    await user.click(screen.getByRole('link', { name: 'フォロワー' }))

    await waitFor(() => expect(location()).toHaveTextContent('/users/jiro/followers'))
    expect(await screen.findByRole('article', { name: '利用者8（@user8）' })).toBeInTheDocument()
  })

  it('20人ずつ読み、下まで来たら続きを読む。終わりに文は出さない', async () => {
    serveProfiles({ jiro: makeProfile() })
    const list = Array.from({ length: 25 }, (_, index) => makeRow(25 - index))
    const calls = serveFollowList('followers', list)
    await openPage('/users/jiro/followers', '次郎')
    await screen.findByRole('article', { name: '利用者25（@user25）' })
    expect(rows()).toHaveLength(20)

    act(() => intersectAll())
    await waitFor(() => expect(rows()).toHaveLength(25))
    expect(calls.map((params) => params.get('cursor'))).toEqual([null, '6'])
    expect(screen.queryByText(/これ以上/)).toBeNull()
  })
})

describe('S-09 一覧：行から移る', () => {
  it('行を押すと、その人のプロフィールへ移る（ボタンを押したときは移らない）', async () => {
    serveProfiles({
      jiro: makeProfile(),
      user7: makeProfile({
        user: { ...makeProfile().user, handle: 'user7', displayName: '利用者7' },
      }),
    })
    serveFollowList('following', [makeRow(7)])
    serveUserPosts([])
    server.use(
      http.post('/api/users/user7/follow', () =>
        HttpResponse.json(ok({ following: true, followerCount: 1 })),
      ),
    )
    const user = await openPage('/users/jiro/following', '次郎')
    const row = await screen.findByRole('article', { name: '利用者7（@user7）' })

    await user.click(within(row).getByRole('button', { name: 'フォローする' }))
    expect(location()).toHaveTextContent('/users/jiro/following')
    // 一覧からもフォローできる（AC-708）
    expect(within(row).getByRole('button', { name: 'フォロー中' })).toBeInTheDocument()

    await user.click(within(row).getByText('自己紹介7'))
    await waitFor(() => expect(location()).toHaveTextContent('/users/user7'))
  })

  it('行に移って Enter を押しても、プロフィールへ移る', async () => {
    serveProfiles({ jiro: makeProfile() })
    serveFollowList('following', [makeRow(7)])
    serveUserPosts([])
    const user = await openPage('/users/jiro/following', '次郎')
    const row = await screen.findByRole('article', { name: '利用者7（@user7）' })

    row.focus()
    await user.keyboard('{Enter}')

    await waitFor(() => expect(location()).toHaveTextContent('/users/user7'))
  })
})

describe('S-09 一覧：空・読めないとき（07 の6章）', () => {
  it('フォロー中が0人なら「まだだれもフォローしていません」と、押せない「ユーザーを探す」', async () => {
    serveProfiles({ jiro: makeProfile() })
    serveFollowList('following', [])
    await openPage('/users/jiro/following', '次郎')

    expect(await screen.findByText('まだだれもフォローしていません')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'ユーザーを探す' })).toHaveAttribute(
      'aria-disabled',
      'true',
    )
  })

  it('フォロワーが0人なら「まだフォロワーはいません」', async () => {
    serveProfiles({ jiro: makeProfile() })
    serveFollowList('followers', [])
    await openPage('/users/jiro/followers', '次郎')

    expect(await screen.findByText('まだフォロワーはいません')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'ユーザーを探す' })).toBeNull()
  })

  it('読めなければ「一覧を読み込めませんでした」。もう一度読み込める', async () => {
    serveProfiles({ jiro: makeProfile() })
    serveFollowList('followers', 'error')
    const user = await openPage('/users/jiro/followers', '次郎')

    await screen.findByText('一覧を読み込めませんでした')
    serveFollowList('followers', [makeRow(9)])
    await user.click(screen.getByRole('button', { name: 'もう一度読み込む' }))
    expect(await screen.findByRole('article', { name: '利用者9（@user9）' })).toBeInTheDocument()
  })

  it('いない ID なら、タブを消して「このユーザーは見つかりません」', async () => {
    serveProfiles({})
    server.use(
      http.get('/api/users/:handle/following', () =>
        HttpResponse.json(fail('NOT_FOUND', 'このユーザーは見つかりません'), { status: 404 }),
      ),
    )
    await openPage('/users/nobody/following', '@nobody')

    expect(await screen.findByText('このユーザーは見つかりません')).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: '一覧の種類' })).toBeNull()
    expect(screen.getByRole('link', { name: 'ホームへ戻る' })).toBeInTheDocument()
  })
})

describe('S-09 一覧：タブを替えたあとの「戻る」（L4）', () => {
  function serveBoth() {
    serveProfiles({ jiro: makeProfile() })
    serveFollowList('following', [makeRow(7)])
    serveFollowList('followers', [makeRow(6)])
    server.use(refreshSucceeds)
  }

  it('住所を直接開いてタブを替えても、「戻る」でアプリの外へ出ず、タイムラインへ移る', async () => {
    serveBoth()
    const user = userEvent.setup()
    renderBrowserApp('/users/jiro/following')
    await screen.findByRole('heading', { name: '次郎', level: 1 }, { timeout: 5000 })

    await user.click(screen.getByRole('link', { name: 'フォロワー' }))
    await waitFor(() => expect(location()).toHaveTextContent('/users/jiro/followers'))
    await user.click(screen.getByRole('button', { name: '戻る' }))

    await waitFor(() => expect(location()).toHaveTextContent(/^\/$/))
  })

  it('アプリの中から来たら、タブを替えても「戻る」で来た画面へ戻る', async () => {
    serveBoth()
    serveUserPosts([])
    const user = userEvent.setup()
    renderApp(['/users/jiro', '/users/jiro/following'])
    await screen.findByRole('heading', { name: '次郎', level: 1 }, { timeout: 5000 })

    await user.click(screen.getByRole('link', { name: 'フォロワー' }))
    await waitFor(() => expect(location()).toHaveTextContent('/users/jiro/followers'))
    await user.click(screen.getByRole('button', { name: '戻る' }))

    await waitFor(() => expect(location()).toHaveTextContent(/^\/users\/jiro$/))
  })
})
