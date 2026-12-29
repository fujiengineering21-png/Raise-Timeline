import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { setAccessToken } from '../../api/client'
import { ToastProvider } from '../../components/ToastProvider'
import { fail, makePost, ok } from '../../test/fixtures'
import { makeGate } from '../../test/gate'
import { server } from '../../test/server'
import { LIKE_FAILED, LikeButton } from './LikeButton'
import type { Post } from './postApi'

// いいねのボタンだけを出して、親から届く値と、返事の重なりを確かめる

function renderButton(post: Post) {
  const view = render(
    <ToastProvider>
      <LikeButton post={post} />
    </ToastProvider>,
  )
  const rerender = (next: Post) =>
    view.rerender(
      <ToastProvider>
        <LikeButton post={next} />
      </ToastProvider>,
    )
  return { rerender }
}

const button = () => screen.getByRole('button', { name: /^いいね/ })

async function settle() {
  await act(() => new Promise((resolve) => setTimeout(resolve, 50)))
}

/** いいねの返事を、gate が開くまで止める */
function serveHeldLike(answer: () => Response) {
  const gate = makeGate()
  let answered = false
  server.use(
    http.post('/api/posts/1/like', async () => {
      await gate.wait
      answered = true
      return answer()
    }),
  )
  return { gate, answered: () => answered }
}

describe('いいねのボタン：親から新しい値が届いたとき', () => {
  it('返事を待っていないときは、その値にそろえる', () => {
    const { rerender } = renderButton(makePost(1, { likeCount: 1 }))

    rerender(makePost(1, { likeCount: 9, likedByMe: true }))
    expect(button()).toHaveAccessibleName('いいね 9件')
    expect(button()).toHaveAttribute('aria-pressed', 'true')
  })

  it('返事を待っている間は、押した見た目を変えず、返事の値を使う', async () => {
    setAccessToken('access-taro', 1)
    const like = serveHeldLike(() => HttpResponse.json(ok({ liked: true, likeCount: 6 })))
    const user = userEvent.setup()
    const { rerender } = renderButton(makePost(1, { likeCount: 0 }))

    await user.click(button())
    rerender(makePost(1, { likeCount: 5 }))
    expect(button()).toHaveAccessibleName('いいね 1件')
    like.gate.open()

    await waitFor(() => expect(button()).toHaveAccessibleName('いいね 6件'))
    expect(button()).toHaveAttribute('aria-pressed', 'true')
  })
})

describe('いいねのボタン：押している途中で人が替わったとき', () => {
  it.each([
    ['成功', () => HttpResponse.json(ok({ liked: true, likeCount: 1 }))],
    ['失敗', () => HttpResponse.json(fail('INTERNAL_ERROR', '不具合'), { status: 500 })],
  ])('返事（%s）を使わず、知らせず、親から届いた次の人の値にそろえる', async (_name, answer) => {
    setAccessToken('access-taro', 1)
    const like = serveHeldLike(answer)
    const user = userEvent.setup()
    const { rerender } = renderButton(makePost(1, { likeCount: 0 }))

    await user.click(button())
    setAccessToken('access-jiro', 2)
    rerender(makePost(1, { likeCount: 3, likedByMe: true }))
    like.gate.open()
    await waitFor(() => expect(like.answered()).toBe(true))
    await settle()

    expect(button()).toHaveAccessibleName('いいね 3件')
    expect(button()).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByText(LIKE_FAILED)).toBeNull()
  })
})

describe('いいねのボタン：ログインが切れたとき（401）', () => {
  it('ログイン画面へ移るので、「いいねできませんでした」は出さない', async () => {
    setAccessToken('access-taro', 1)
    server.use(
      http.post('/api/posts/1/like', () =>
        HttpResponse.json(fail('TOKEN_INVALID', '期限切れ'), { status: 401 }),
      ),
    )
    const user = userEvent.setup()
    renderButton(makePost(1, { likeCount: 0 }))

    await user.click(button())
    await waitFor(() => expect(button()).toHaveAccessibleName('いいね 0件'))
    await settle()
    expect(screen.queryByText(LIKE_FAILED)).toBeNull()
  })
})
