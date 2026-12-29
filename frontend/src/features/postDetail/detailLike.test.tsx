import { screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { fail, makeComment, makePost, myComment, ok } from '../../test/fixtures'
import { commentInput, openDetail, serveComments } from '../../test/postDetail'
import { server } from '../../test/server'

// 投稿詳細のいいね：読み直したときにそろえ直し、書き換えただけではそろえ直さない
// （2026-12-29 のレビュー L2）

const likeButton = () =>
  within(screen.getByRole('article', { name: /さんの投稿$/ })).getByRole('button', {
    name: /^いいね/,
  })

function serveLikeOnce() {
  server.use(
    http.post('/api/posts/1/like', () => HttpResponse.json(ok({ liked: true, likeCount: 1 }))),
  )
}

describe('投稿詳細のいいね（L2）', () => {
  it('コメントして数が変わっても、押したハートは戻さない', async () => {
    server.use(http.get('/api/posts/1', () => HttpResponse.json(ok(makePost(1)))))
    serveComments([makeComment(1)])
    serveLikeOnce()
    server.use(
      http.post('/api/posts/1/comments', () =>
        HttpResponse.json(ok({ comment: myComment(2), commentCount: 2 }), { status: 201 }),
      ),
    )
    const user = await openDetail()
    await screen.findByText('コメント1')
    await user.click(likeButton())
    await waitFor(() => expect(likeButton()).toHaveAccessibleName('いいね 1件'))

    await user.type(commentInput(), '書いた')
    await user.click(screen.getByRole('button', { name: '返信する' }))
    expect(await screen.findByText('コメントしました')).toBeInTheDocument()

    expect(likeButton()).toHaveAccessibleName('いいね 1件')
    expect(likeButton()).toHaveAttribute('aria-pressed', 'true')
  })

  it('投稿を読み直したら、値が前と同じでも、その値にそろえる', async () => {
    // サーバーでは、ほかのタブで取り消されて 0件に戻っている
    let postReads = 0
    server.use(
      http.get('/api/posts/1', () => {
        postReads += 1
        return HttpResponse.json(ok(makePost(1, { commentCount: postReads === 1 ? 2 : 1 })))
      }),
    )
    serveComments([makeComment(1), myComment(2, { body: '自分のコメント' })])
    serveLikeOnce()
    // もうないコメントを消すと、数を合わせるために投稿を読み直す
    server.use(
      http.delete('/api/comments/2', () =>
        HttpResponse.json(fail('NOT_FOUND', 'このコメントは見つかりません'), { status: 404 }),
      ),
    )
    const user = await openDetail()
    await screen.findByText('自分のコメント')
    await user.click(likeButton())
    await waitFor(() => expect(likeButton()).toHaveAccessibleName('いいね 1件'))

    const mine = screen.getByRole('article', { name: '太郎さんのコメント' })
    await user.click(within(mine).getByRole('button', { name: 'メニュー' }))
    await user.click(screen.getByRole('menuitem', { name: '削除' }))
    await user.click(screen.getByRole('button', { name: '削除する' }))

    await waitFor(() => expect(postReads).toBe(2))
    await waitFor(() => expect(likeButton()).toHaveAccessibleName('いいね 0件'))
    expect(likeButton()).toHaveAttribute('aria-pressed', 'false')
  })
})
