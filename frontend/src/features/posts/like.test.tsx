import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { refreshSession } from '../../api/client'
import { ACCOUNT_SWITCHED } from '../../lib/messages'
import { authResponse, fail, jiro, makePost, ok } from '../../test/fixtures'
import { makeGate } from '../../test/gate'
import { renderApp } from '../../test/renderApp'
import { server } from '../../test/server'
import { openHome, serveTimeline } from '../../test/timeline'
import type { LikeResult } from './postApi'

// 機能定義書 04（いいね）：R-401〜R-405・6章

const likeButton = () =>
  within(screen.getByRole('article')).getByRole('button', { name: /^いいね/ })

/** いいねの返事の作り物。answer の順に返す（足りなければ最後のものを使う） */
function serveLike(answers: (() => Promise<Response> | Response)[]) {
  const calls: string[] = []
  const handle = ({ request }: { request: Request }) => {
    calls.push(request.method)
    const answer = answers[Math.min(calls.length - 1, answers.length - 1)]
    if (!answer) {
      throw new Error('返事を用意していません')
    }
    return answer()
  }
  server.use(http.post('/api/posts/1/like', handle), http.delete('/api/posts/1/like', handle))
  return calls
}

const liked = (result: LikeResult) => () => HttpResponse.json(ok(result))

describe('いいね（R-401〜R-405）', () => {
  it('押すと、返事を待たずに赤いハートと数を1増やし、もう一度押すと取り消す', async () => {
    const gate = makeGate()
    serveTimeline([makePost(1)])
    const calls = serveLike([
      async () => {
        await gate.wait
        return HttpResponse.json(ok({ liked: true, likeCount: 1 }))
      },
      liked({ liked: false, likeCount: 0 }),
    ])
    const user = await openHome()
    await screen.findByText('投稿1')
    expect(likeButton()).toHaveAttribute('aria-pressed', 'false')

    await user.click(likeButton())
    expect(likeButton()).toHaveAttribute('aria-pressed', 'true')
    expect(likeButton()).toHaveAccessibleName('いいね 1件')
    gate.open()
    await waitFor(() => expect(calls).toEqual(['POST']))

    await user.click(likeButton())
    expect(likeButton()).toHaveAttribute('aria-pressed', 'false')
    expect(likeButton()).toHaveAccessibleName('いいね 0件')
    await waitFor(() => expect(calls).toEqual(['POST', 'DELETE']))
    // 押しても、詳細の画面へは移らない
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/$/)
  })

  it('数は、サーバーが返した値にそろえる（ほかの人のいいねも入る）', async () => {
    serveTimeline([makePost(1, { likeCount: 3 })])
    serveLike([liked({ liked: true, likeCount: 7 })])
    const user = await openHome()
    await screen.findByText('投稿1')

    await user.click(likeButton())
    await waitFor(() => expect(likeButton()).toHaveAccessibleName('いいね 7件'))
  })

  it('連打しても、最後に押した分の返事で見た目を決める', async () => {
    const first = makeGate()
    serveTimeline([makePost(1)])
    serveLike([
      async () => {
        await first.wait
        return HttpResponse.error()
      },
      liked({ liked: false, likeCount: 0 }),
      liked({ liked: true, likeCount: 1 }),
    ])
    const user = await openHome()
    await screen.findByText('投稿1')

    await user.click(likeButton())
    await user.click(likeButton())
    await user.click(likeButton())
    await waitFor(() => expect(likeButton()).toHaveAccessibleName('いいね 1件'))
    // 先に押した分が失敗しても、あとで押した分があるので、戻さず、知らせない
    first.open()
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)))
    expect(likeButton()).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByText('いいねできませんでした。もう一度お試しください')).toBeNull()
  })
})

describe('いいねのエラー（04 の6章）', () => {
  it.each([
    ['通信の失敗', () => HttpResponse.error(), 'いいねできませんでした。もう一度お試しください'],
    [
      'サーバーの不具合（500）',
      () => HttpResponse.json(fail('INTERNAL_ERROR', '不具合'), { status: 500 }),
      'いいねできませんでした。もう一度お試しください',
    ],
    [
      '投稿がもうない（404）',
      () => HttpResponse.json(fail('NOT_FOUND', 'この投稿は削除されました'), { status: 404 }),
      'この投稿は削除されました',
    ],
    [
      '押しすぎ（429）',
      () => HttpResponse.json(fail('TOO_MANY_REQUESTS', 'Too Many'), { status: 429 }),
      '少し時間をおいてお試しください',
    ],
  ])('%s：元の見た目に戻して、知らせる', async (_name, answer, message) => {
    serveTimeline([makePost(1, { likeCount: 2, likedByMe: true })])
    serveLike([answer])
    const user = await openHome()
    await screen.findByText('投稿1')

    await user.click(likeButton())
    expect(await screen.findByText(message)).toBeInTheDocument()
    expect(likeButton()).toHaveAttribute('aria-pressed', 'true')
    expect(likeButton()).toHaveAccessibleName('いいね 2件')
  })
})

describe('押している途中で人が替わったとき', () => {
  it('前の人の返事で、次の人の見た目を変えない', async () => {
    const gate = makeGate()
    let refreshes = 0
    server.use(
      http.post('/api/auth/refresh', () => {
        refreshes += 1
        return HttpResponse.json(
          ok(refreshes === 1 ? authResponse('access-taro') : authResponse('access-jiro', jiro)),
        )
      }),
    )
    serveTimeline([makePost(1)])
    let answered = false
    serveLike([
      async () => {
        await gate.wait
        answered = true
        return HttpResponse.json(ok({ liked: true, likeCount: 1 }))
      },
    ])
    const user = userEvent.setup()
    renderApp('/')
    await screen.findByText('投稿1')

    await user.click(likeButton())
    await act(async () => {
      await refreshSession()
    })
    await screen.findByText(ACCOUNT_SWITCHED)
    gate.open()
    await waitFor(() => expect(answered).toBe(true))
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)))

    expect(likeButton()).toHaveAttribute('aria-pressed', 'false')
    expect(likeButton()).toHaveAccessibleName('いいね 0件')
  })
})
