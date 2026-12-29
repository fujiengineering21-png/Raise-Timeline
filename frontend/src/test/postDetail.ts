import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import type { Comment } from '../features/postDetail/commentApi'
import type { Post } from '../features/posts/postApi'
import { fail, makeComment, ok } from './fixtures'
import { refreshSucceeds } from './handlers'
import { renderApp } from './renderApp'
import { server } from './server'

/** id が 1 から count まで（古い順）のコメント */
export function commentsAsc(
  count: number,
  make: (id: number) => Comment = (id) => makeComment(id),
): Comment[] {
  return Array.from({ length: count }, (_, index) => make(index + 1))
}

/** GET /api/posts/{id} の作り物。post が null なら 404。呼ばれた回数を返す */
export function servePost(post: Post | null): { calls: number } {
  const counter = { calls: 0 }
  server.use(
    http.get('/api/posts/:id', () => {
      counter.calls += 1
      if (!post) {
        return HttpResponse.json(
          fail('NOT_FOUND', 'この投稿は見つかりません。削除された可能性があります'),
          { status: 404 },
        )
      }
      return HttpResponse.json(ok(post))
    }),
  )
  return counter
}

/**
 * GET /api/posts/{id}/comments の作り物。サーバーと同じく、cursor より大きい ID を古い順に20件返す。
 * comments は古い順。テストの途中で中身を足し引きすると、次の読み込みに出る
 */
export function serveComments(comments: Comment[], pageSize = 20): URLSearchParams[] {
  const calls: URLSearchParams[] = []
  server.use(
    http.get('/api/posts/:id/comments', ({ request }) => {
      const params = new URL(request.url).searchParams
      calls.push(params)
      const cursor = params.get('cursor')
      const rest =
        cursor === null ? comments : comments.filter((comment) => comment.id > Number(cursor))
      const items = rest.slice(0, pageSize)
      const last = items[items.length - 1]
      const nextCursor = rest.length > pageSize && last ? last.id : null
      return HttpResponse.json(ok({ items, nextCursor }))
    }),
  )
  return calls
}

/** ログインした状態で、投稿詳細を開く（path は /posts/1 など） */
export async function openDetail(path = '/posts/1') {
  server.use(refreshSucceeds)
  const user = userEvent.setup()
  renderApp(path)
  await screen.findByRole('heading', { name: '投稿' })
  return user
}

/** コメントの入力欄（「返信を書く」） */
export function commentInput(): HTMLElement {
  return screen.getByRole('textbox', { name: '返信を書く' })
}
