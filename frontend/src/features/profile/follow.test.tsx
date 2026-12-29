import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { refreshSession, setAccessToken } from '../../api/client'
import { createQueryClient } from '../../api/queryClient'
import { ACCOUNT_SWITCHED } from '../../lib/messages'
import { authResponse, fail, jiro, ok } from '../../test/fixtures'
import {
  makeProfile,
  makeRow,
  openPage,
  serveFollowList,
  serveFollowServer,
  serveProfiles,
  serveUserPosts,
} from '../../test/profile'
import { renderApp } from '../../test/renderApp'
import { server } from '../../test/server'
import { followKey, sendFollow, type FollowVariables } from './followMutation'
import { FOLLOW_FAILED } from './FollowButton'

// フォローのボタン（07 の R-701〜R-706）。いいねのボタンと同じ仕組みで送る

/** 名前が「フォローする」「フォロー中」「フォローをやめる」のどれかのボタン */
const followButton = () => screen.getByRole('button', { name: /^フォロー/ })
const followerLink = () => screen.getByRole('link', { name: /フォロワー$/ })
const location = () => screen.getByTestId('location')

async function settle() {
  await act(() => new Promise((resolve) => setTimeout(resolve, 50)))
}

describe('フォローする・やめる（R-701・R-704〜R-706）', () => {
  it('押すとすぐ「フォロー中」になり、フォロワーの数が1増える。返事の数を出す（AC-701）', async () => {
    const follow = serveFollowServer(makeProfile({ followerCount: 5 }), true)
    serveUserPosts([])
    const user = await openPage('/users/jiro', '次郎')

    await user.click(followButton())
    // 返事を待っている間も、押した状態を出す
    expect(followButton()).toHaveTextContent('フォロー中')
    expect(followButton()).toHaveAttribute('aria-pressed', 'true')
    expect(followerLink()).toHaveAccessibleName('6 フォロワー')

    follow.gate.open()
    await waitFor(() => expect(follow.methods()).toEqual(['POST']))
    await settle()
    expect(followerLink()).toHaveAccessibleName('6 フォロワー')
  })

  it('フォロー中にマウスを置くと「フォローをやめる」。押すとやめて、数が1減る（AC-703）', async () => {
    const follow = serveFollowServer(makeProfile({ isFollowing: true, followerCount: 5 }))
    serveUserPosts([])
    const user = await openPage('/users/jiro', '次郎')

    await user.hover(followButton())
    expect(followButton()).toHaveTextContent('フォローをやめる')
    await user.click(followButton())

    expect(followButton()).toHaveTextContent('フォローする')
    expect(followerLink()).toHaveAccessibleName('4 フォロワー')
    await waitFor(() => expect(follow.methods()).toEqual(['DELETE']))
    await user.unhover(followButton())
    expect(followButton()).toHaveTextContent('フォローする')
  })

  it('素早く「フォロー → やめる → フォロー」と押しても、順に送り、最後の状態にする', async () => {
    const follow = serveFollowServer(makeProfile(), true)
    serveUserPosts([])
    const user = await openPage('/users/jiro', '次郎')

    await user.click(followButton())
    await user.click(followButton())
    await user.click(followButton())
    expect(followButton()).toHaveTextContent('フォロー中')
    // 最初の返事が来るまで、次は送らない（2つを並べて送らない）
    await settle()
    expect(follow.methods()).toEqual(['POST'])

    follow.gate.open()
    await settle()
    // サーバーはもう「フォロー中」。最後の状態と同じなので、続けて送らない
    expect(follow.methods()).toEqual(['POST'])
    expect(followButton()).toHaveTextContent('フォロー中')
    expect(follow.current().isFollowing).toBe(true)
  })

  it('素早く「フォロー → やめる」と押したら、やめるを後から送る（順番が入れ替わらない）', async () => {
    const follow = serveFollowServer(makeProfile({ followerCount: 5 }), true)
    serveUserPosts([])
    const user = await openPage('/users/jiro', '次郎')

    await user.click(followButton())
    await user.click(followButton())
    follow.gate.open()

    await waitFor(() => expect(follow.methods()).toEqual(['POST', 'DELETE']))
    await settle()
    expect(followButton()).toHaveTextContent('フォローする')
    expect(followerLink()).toHaveAccessibleName('5 フォロワー')
    expect(follow.current().isFollowing).toBe(false)
  })
})

describe('フォローに失敗したとき（07 の6章）', () => {
  it.each([
    [500, fail('INTERNAL_ERROR', '不具合'), FOLLOW_FAILED],
    [404, fail('NOT_FOUND', 'このユーザーは見つかりません'), 'このユーザーは見つかりません'],
    [429, fail('TOO_MANY_REQUESTS', '多すぎます'), '少し時間をおいてお試しください'],
  ])('%s：元に戻して知らせる', async (status, body, message) => {
    serveProfiles({ jiro: makeProfile({ followerCount: 5 }) })
    serveUserPosts([])
    server.use(http.post('/api/users/jiro/follow', () => HttpResponse.json(body, { status })))
    const user = await openPage('/users/jiro', '次郎')

    await user.click(followButton())

    expect(await screen.findByText(message)).toBeInTheDocument()
    expect(followButton()).toHaveTextContent('フォローする')
    expect(followerLink()).toHaveAccessibleName('5 フォロワー')
  })

  it('通信が切れていたら、待たずに元に戻して知らせる', async () => {
    serveProfiles({ jiro: makeProfile() })
    serveUserPosts([])
    server.use(http.post('/api/users/jiro/follow', () => HttpResponse.error()))
    const user = await openPage('/users/jiro', '次郎')

    await user.click(followButton())

    expect(await screen.findByText(FOLLOW_FAILED)).toBeInTheDocument()
    expect(followButton()).toHaveTextContent('フォローする')
  })
})

describe('押したあとに画面を移ったとき', () => {
  it('プロフィールで押し直した分も、一覧へ移った先で順に送り、最後の状態を出す', async () => {
    const follow = serveFollowServer(makeProfile(), true)
    serveUserPosts([])
    const row = makeRow(2, { user: { ...makeRow(2).user, handle: 'jiro', displayName: '次郎' } })
    serveFollowList('followers', [row])
    const user = await openPage('/users/jiro', '次郎')

    // フォロー → やめる。フォローの返事を待っている間に、フォロワーの一覧へ移る
    await user.click(followButton())
    await user.click(followButton())
    await user.click(followerLink())
    await waitFor(() => expect(location()).toHaveTextContent('/users/jiro/followers'))
    await screen.findByRole('article', { name: '次郎（@jiro）' })
    expect(followButton()).toHaveTextContent('フォローする')

    follow.gate.open()
    await waitFor(() => expect(follow.methods()).toEqual(['POST', 'DELETE']))
    await settle()
    expect(followButton()).toHaveTextContent('フォローする')
    expect(follow.current().isFollowing).toBe(false)
  })
})

describe('フォローを送っている途中で、人が替わったとき', () => {
  it('前の人が押し直した分を、次の人のフォローとして送らない', async () => {
    let refreshes = 0
    server.use(
      http.post('/api/auth/refresh', () => {
        refreshes += 1
        return HttpResponse.json(
          ok(refreshes === 1 ? authResponse('access-taro') : authResponse('access-jiro', jiro)),
        )
      }),
    )
    // 太郎が、三郎をフォロー → やめる（やめるは、フォローの返事を待っている）
    const saburo = makeProfile({
      user: { ...makeProfile().user, id: 3, handle: 'saburo', displayName: '三郎' },
    })
    const follow = serveFollowServer(saburo, true)
    serveUserPosts([])
    const user = userEvent.setup()
    renderApp('/users/saburo')
    await screen.findByRole('heading', { name: '三郎', level: 1 })

    await user.click(followButton())
    await user.click(followButton())
    await act(async () => {
      await refreshSession()
    })
    await screen.findByText(ACCOUNT_SWITCHED)
    follow.gate.open()
    await waitFor(() => expect(follow.methods()).toEqual(['POST']))
    await settle()

    // やめるは送らない（送ると、次郎の鍵で、次郎のフォローをやめてしまう）
    expect(follow.calls).toEqual([{ method: 'POST', token: 'Bearer access-taro' }])
    expect(screen.queryByText(FOLLOW_FAILED)).toBeNull()
  })

  it('sendFollow：送る順が来たときに人が替わっていたら、送らない', async () => {
    const calls: string[] = []
    server.use(
      http.post('/api/users/jiro/follow', () => {
        calls.push('POST')
        return HttpResponse.json(ok({ following: true, followerCount: 1 }))
      }),
    )
    setAccessToken('access-jiro', 2)
    const variables: FollowVariables = {
      handle: 'jiro',
      following: true,
      userId: 1,
      myHandle: 'taro',
    }

    const result = await sendFollow(variables, {
      client: createQueryClient({ retry: false }),
      meta: undefined,
      mutationKey: followKey(1, 'jiro'),
    })

    expect(result).toBeNull()
    expect(calls).toEqual([])
  })
})

describe('自分はフォローできない（R-703・AC-705）', () => {
  it('一覧の自分の行には、ボタンを出さない', async () => {
    serveProfiles({ jiro: makeProfile() })
    serveFollowList('followers', [makeRow(1, { isMe: true }), makeRow(4)])
    await openPage('/users/jiro/followers', '次郎')

    const me = await screen.findByRole('article', { name: '利用者1（@user1）' })
    expect(me.querySelector('button')).toBeNull()
    const other = screen.getByRole('article', { name: '利用者4（@user4）' })
    fireEvent.mouseEnter(other)
    expect(other.querySelector('button')).toHaveTextContent('フォローする')
  })
})
