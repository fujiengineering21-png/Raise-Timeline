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
import { LIKE_FAILED } from './LikeButton'
import type { LikeResult } from './postApi'

// 機能定義書 04（いいね）：R-401〜R-405・6章

const likeButton = () =>
  within(screen.getByRole('article')).getByRole('button', { name: /^いいね/ })

/** 返事を処理しきるまで少し待つ（「出ないこと」「送らないこと」を確かめる前に） */
async function settle() {
  await act(() => new Promise((resolve) => setTimeout(resolve, 50)))
}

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
})

describe('返事を待っている間に押し直したとき（R-405）', () => {
  /** 1回目の返事だけ、gate が開くまで止める */
  function serveFirstHeld(first: () => Response, rest: (() => Response)[] = []) {
    const gate = makeGate()
    const calls = serveLike([
      async () => {
        await gate.wait
        return first()
      },
      ...rest,
    ])
    return { gate, calls }
  }

  async function clickTimes(user: Awaited<ReturnType<typeof openHome>>, times: number) {
    for (let index = 0; index < times; index += 1) {
      await user.click(likeButton())
    }
  }

  it('送るのは1つずつ。最後の状態が返事と同じなら、続けて送らない', async () => {
    serveTimeline([makePost(1)])
    const like = serveFirstHeld(liked({ liked: true, likeCount: 1 }))
    const user = await openHome()
    await screen.findByText('投稿1')

    // いいね → 取り消し → いいね。見た目は押すたびに変わるが、送るのは最初の1つだけ
    await clickTimes(user, 3)
    expect(likeButton()).toHaveAttribute('aria-pressed', 'true')
    expect(likeButton()).toHaveAccessibleName('いいね 1件')
    await settle()
    expect(like.calls).toEqual(['POST'])

    like.gate.open()
    await waitFor(() => expect(likeButton()).toHaveAccessibleName('いいね 1件'))
    await settle()
    expect(like.calls).toEqual(['POST'])
    expect(likeButton()).toHaveAttribute('aria-pressed', 'true')
  })

  it('返事が届いたとき、最後の状態と違えば、そのあとで次を送る', async () => {
    serveTimeline([makePost(1, { likeCount: 4 })])
    const like = serveFirstHeld(liked({ liked: true, likeCount: 6 }), [
      liked({ liked: false, likeCount: 5 }),
    ])
    const user = await openHome()
    await screen.findByText('投稿1')

    await clickTimes(user, 2)
    expect(likeButton()).toHaveAttribute('aria-pressed', 'false')
    expect(likeButton()).toHaveAccessibleName('いいね 4件')
    await settle()
    // 取り消しは、いいねの返事が来るまで送らない（追い越して、サーバーとずれないように）
    expect(like.calls).toEqual(['POST'])

    like.gate.open()
    await waitFor(() => expect(like.calls).toEqual(['POST', 'DELETE']))
    await waitFor(() => expect(likeButton()).toHaveAccessibleName('いいね 5件'))
    expect(likeButton()).toHaveAttribute('aria-pressed', 'false')
  })

  it('待っていた分が失敗したら、最後の状態をもう一度送る。それも失敗したら、確かめられた値に戻して知らせる', async () => {
    serveTimeline([makePost(1)])
    const like = serveFirstHeld(() => HttpResponse.error(), [() => HttpResponse.error()])
    const user = await openHome()
    await screen.findByText('投稿1')

    // いいね → 取り消し → いいね。最初のいいねが失敗しても、最後の状態（いいね）を送る
    await clickTimes(user, 3)
    like.gate.open()
    expect(await screen.findByText(LIKE_FAILED)).toBeInTheDocument()
    expect(like.calls).toEqual(['POST', 'POST'])
    expect(likeButton()).toHaveAttribute('aria-pressed', 'false')
    expect(likeButton()).toHaveAccessibleName('いいね 0件')
    await settle()
    // 知らせるのは1回だけ
    expect(screen.getAllByText(LIKE_FAILED)).toHaveLength(1)
  })

  it('待っていた分が失敗しても、もう一度送った最後の状態が届けば、知らせない', async () => {
    serveTimeline([makePost(1)])
    const like = serveFirstHeld(() => HttpResponse.error(), [liked({ liked: true, likeCount: 1 })])
    const user = await openHome()
    await screen.findByText('投稿1')

    await clickTimes(user, 3)
    like.gate.open()
    await waitFor(() => expect(like.calls).toEqual(['POST', 'POST']))
    await waitFor(() => expect(likeButton()).toHaveAccessibleName('いいね 1件'))
    await settle()
    expect(likeButton()).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByText(LIKE_FAILED)).toBeNull()
  })

  it('待っていた分が失敗しても、最後の状態がもとの値と同じなら、知らせない', async () => {
    serveTimeline([makePost(1)])
    const like = serveFirstHeld(() => HttpResponse.error())
    const user = await openHome()
    await screen.findByText('投稿1')

    await clickTimes(user, 2)
    like.gate.open()
    await waitFor(() => expect(like.calls).toEqual(['POST']))
    await settle()
    expect(likeButton()).toHaveAttribute('aria-pressed', 'false')
    expect(likeButton()).toHaveAccessibleName('いいね 0件')
    expect(screen.queryByText(LIKE_FAILED)).toBeNull()
    expect(like.calls).toEqual(['POST'])
  })

  it('続けて送った分が失敗したら、その前の返事の値に戻して知らせる', async () => {
    serveTimeline([makePost(1, { likeCount: 2 })])
    const like = serveFirstHeld(liked({ liked: true, likeCount: 3 }), [
      () => HttpResponse.json(fail('INTERNAL_ERROR', '不具合'), { status: 500 }),
    ])
    const user = await openHome()
    await screen.findByText('投稿1')

    await clickTimes(user, 2)
    like.gate.open()
    expect(await screen.findByText(LIKE_FAILED)).toBeInTheDocument()
    expect(like.calls).toEqual(['POST', 'DELETE'])
    expect(likeButton()).toHaveAttribute('aria-pressed', 'true')
    expect(likeButton()).toHaveAccessibleName('いいね 3件')
  })
})

describe('読み直したとき（2026-12-29 のレビュー L2）', () => {
  it('読み直した値が前と同じでも、ハートと数をその値にそろえる', async () => {
    // サーバーでは、ほかのタブで取り消されて 0件に戻っている（読み直すと、開いたときと同じ値が届く）
    serveTimeline([makePost(1)])
    serveLike([liked({ liked: true, likeCount: 1 })])
    const user = await openHome()
    await screen.findByText('投稿1')
    await user.click(likeButton())
    await waitFor(() => expect(likeButton()).toHaveAccessibleName('いいね 1件'))
    await settle()

    // 選んでいるタブの押し直しで、最新を読み直す（R-207）
    await user.click(screen.getByRole('tab', { name: 'すべて' }))
    await waitFor(() => expect(likeButton()).toHaveAccessibleName('いいね 0件'))
    expect(likeButton()).toHaveAttribute('aria-pressed', 'false')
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
