import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { refreshSession } from '../../api/client'
import { ACCOUNT_SWITCHED } from '../../lib/messages'
import { authResponse, jiro, makePost, ok } from '../../test/fixtures'
import { makeGate } from '../../test/gate'
import { serveComments } from '../../test/postDetail'
import { renderApp } from '../../test/renderApp'
import { server } from '../../test/server'
import { openHome, serveTimelineHeld } from '../../test/timeline'

// いいねの送る順（2026-12-29 の再レビュー M1・M2）と、送っている途中で人が替わったとき

const postArticle = () => screen.getByRole('article', { name: /さんの投稿$/ })
const likeButton = () => within(postArticle()).getByRole('button', { name: /^いいね/ })
const location = () => screen.getByTestId('location')

/** 返事を処理しきるまで少し待つ（「送らないこと」を確かめる前に） */
async function settle() {
  await act(() => new Promise((resolve) => setTimeout(resolve, 50)))
}

/**
 * サーバーのいいねの作り物。押した状態を覚えて、投稿を読むとその値を返す。
 * holdFirst なら、最初のいいね（POST）は、サーバーでは先に済ませて、返事だけ gate まで止める
 */
function serveLikeServer(holdFirst = false) {
  const gate = makeGate()
  const state = { liked: false, count: 0 }
  const calls: { method: string; token: string | null }[] = []
  const handle = async ({ request }: { request: Request }) => {
    const index = calls.push({
      method: request.method,
      token: request.headers.get('Authorization'),
    })
    state.liked = request.method === 'POST'
    state.count = state.liked ? 1 : 0
    const answer = { liked: state.liked, likeCount: state.count }
    if (holdFirst && index === 1) {
      await gate.wait
    }
    return HttpResponse.json(ok(answer))
  }
  server.use(http.post('/api/posts/1/like', handle), http.delete('/api/posts/1/like', handle))
  const current = () => makePost(1, { likedByMe: state.liked, likeCount: state.count })
  server.use(http.get('/api/posts/1', () => HttpResponse.json(ok(current()))))
  serveComments([])
  return { gate, calls, methods: () => calls.map((call) => call.method), current }
}

describe('古い読み直しの返事が、あとから届いたとき（M1）', () => {
  it('タイムライン：いいねが先に成功したら、古い読み直しで戻さない', async () => {
    const posts = [makePost(1)]
    // 2回目（読み直し）だけ止める。中身は、読み直しを頼んだ時点（いいねの前）のもの
    const timeline = serveTimelineHeld(posts, (_params, index) => index === 1)
    server.use(
      http.post('/api/posts/1/like', () => {
        posts[0] = makePost(1, { likedByMe: true, likeCount: 1 })
        return HttpResponse.json(ok({ liked: true, likeCount: 1 }))
      }),
    )
    const user = await openHome()
    await screen.findByText('投稿1')

    await user.click(screen.getByRole('tab', { name: 'すべて' }))
    await waitFor(() => expect(timeline.calls).toHaveLength(2))
    await user.click(likeButton())
    await waitFor(() => expect(likeButton()).toHaveAccessibleName('いいね 1件'))
    timeline.release()
    await waitFor(() =>
      expect(screen.queryByRole('status', { name: '最新の投稿を読み込み中' })).toBeNull(),
    )
    await settle()

    expect(likeButton()).toHaveAttribute('aria-pressed', 'true')
    expect(likeButton()).toHaveAccessibleName('いいね 1件')
  })
})

describe('押したあとに画面を移ったとき（M2）', () => {
  it('前の画面で押し直した分も、移った先で順に送り、最後の状態を出す', async () => {
    serveTimelineHeld([makePost(1)], () => false)
    const like = serveLikeServer(true)
    const user = await openHome()
    await screen.findByText('投稿1')

    // いいね → 取り消し。いいねの返事を待っている間に、詳細へ移る
    await user.click(likeButton())
    await user.click(likeButton())
    await user.click(screen.getByText('投稿1'))
    await waitFor(() => expect(location()).toHaveTextContent('/posts/1'))
    await screen.findByRole('heading', { name: '投稿' })
    // 詳細の読み込みは、サーバーで先に済んだいいねの値（いいね済み）。見た目は最後に押した状態
    expect(likeButton()).toHaveAttribute('aria-pressed', 'false')
    expect(likeButton()).toHaveAccessibleName('いいね 0件')

    like.gate.open()
    await waitFor(() => expect(like.methods()).toEqual(['POST', 'DELETE']))
    await settle()
    expect(likeButton()).toHaveAttribute('aria-pressed', 'false')
    expect(likeButton()).toHaveAccessibleName('いいね 0件')
    expect(like.current().likedByMe).toBe(false)
  })

  it('移った先で押しても、前の画面の送信と並べて送らない', async () => {
    serveTimelineHeld([makePost(1)], () => false)
    const like = serveLikeServer(true)
    const user = await openHome()
    await screen.findByText('投稿1')

    await user.click(likeButton())
    await user.click(likeButton())
    await user.click(screen.getByText('投稿1'))
    await screen.findByRole('heading', { name: '投稿' })
    // 詳細で、もう一度いいね。前の画面のいいねの返事が来るまで、送らない
    await user.click(likeButton())
    expect(likeButton()).toHaveAttribute('aria-pressed', 'true')
    await settle()
    expect(like.methods()).toEqual(['POST'])

    like.gate.open()
    await waitFor(() => expect(likeButton()).toHaveAccessibleName('いいね 1件'))
    await settle()
    // 最後の状態（いいね）は、もうサーバーに届いているので、続けて送らない
    expect(like.methods()).toEqual(['POST'])
    expect(likeButton()).toHaveAttribute('aria-pressed', 'true')
  })
})

describe('いいねを送っている途中で、人が替わったとき', () => {
  it('前の人が押し直した分を、次の人のいいねとして送らない', async () => {
    let refreshes = 0
    server.use(
      http.post('/api/auth/refresh', () => {
        refreshes += 1
        return HttpResponse.json(
          ok(refreshes === 1 ? authResponse('access-taro') : authResponse('access-jiro', jiro)),
        )
      }),
    )
    serveTimelineHeld([makePost(1)], () => false)
    const like = serveLikeServer(true)
    const user = userEvent.setup()
    renderApp('/')
    await screen.findByText('投稿1')

    // 太郎が、いいね → 取り消し（取り消しは、いいねの返事を待っている）
    await user.click(likeButton())
    await user.click(likeButton())
    await act(async () => {
      await refreshSession()
    })
    await screen.findByText(ACCOUNT_SWITCHED)
    like.gate.open()
    await waitFor(() => expect(like.methods()).toEqual(['POST']))
    await settle()

    // 取り消しは送らない（送ると、次郎の鍵で、次郎のいいねを取り消してしまう）
    expect(like.calls).toEqual([{ method: 'POST', token: 'Bearer access-taro' }])
    expect(likeButton()).toHaveAttribute('aria-pressed', 'false')
    expect(likeButton()).toHaveAccessibleName('いいね 0件')
  })
})
