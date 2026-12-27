import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import type { Post } from '../features/posts/postApi'
import { makePost, ok } from './fixtures'
import { refreshSucceeds } from './handlers'
import { renderApp } from './renderApp'
import { server } from './server'

/** id が count から 1 まで（新しい順）の投稿 */
export function postsDesc(
  count: number,
  make: (id: number) => Post = (id) => makePost(id),
): Post[] {
  return Array.from({ length: count }, (_, index) => make(count - index))
}

/** サーバーと同じく、cursor より小さい ID を新しい順に pageSize 件にした1回分 */
function pageOf(posts: Post[], params: URLSearchParams, pageSize: number) {
  const cursor = params.get('cursor')
  const rest = cursor === null ? posts : posts.filter((post) => post.id < Number(cursor))
  const items = rest.slice(0, pageSize)
  const last = items[items.length - 1]
  const nextCursor = rest.length > pageSize && last ? last.id : null
  return { items, nextCursor }
}

/**
 * GET /api/timeline の作り物。サーバーと同じく、cursor より小さい ID を新しい順に20件返す。
 * posts は新しい順。テストの途中で中身を足し引きすると、次の読み込みに出る
 * 返すのは、届いた依頼の検索の部分（tab・cursor）の一覧
 */
export function serveTimeline(posts: Post[], pageSize = 20): URLSearchParams[] {
  const calls: URLSearchParams[] = []
  server.use(
    http.get('/api/timeline', ({ request }) => {
      const params = new URL(request.url).searchParams
      calls.push(params)
      return HttpResponse.json(ok(pageOf(posts, params, pageSize)))
    }),
  )
  return calls
}

export interface HeldTimeline {
  calls: URLSearchParams[]
  /** 止めている返事を、全部返す */
  release: () => void
}

/**
 * serveTimeline と同じ。ただし hold が true を返した依頼は、release() を呼ぶまで返事を止める
 * （通信が遅いときの重なりを試す）。返す中身は、依頼が届いた時点のもの
 */
export function serveTimelineHeld(
  posts: Post[],
  hold: (params: URLSearchParams, index: number) => boolean,
  pageSize = 20,
): HeldTimeline {
  const calls: URLSearchParams[] = []
  let open: () => void = () => undefined
  const gate = new Promise<void>((resolve) => {
    open = resolve
  })
  server.use(
    http.get('/api/timeline', async ({ request }) => {
      const params = new URL(request.url).searchParams
      const index = calls.push(params) - 1
      const page = pageOf(posts, params, pageSize)
      if (hold(params, index)) {
        await gate
      }
      return HttpResponse.json(ok(page))
    }),
  )
  return { calls, release: () => open() }
}

/** ログインした状態でトップ（タイムライン）を開く */
export async function openHome() {
  server.use(refreshSucceeds)
  const user = userEvent.setup()
  renderApp('/')
  await screen.findByRole('heading', { name: 'ホーム' })
  return user
}

/** 入力欄の「投稿する」ボタン（左のメニューと、スマホの丸いボタンにも同じ名前がある） */
export function submitButton(): HTMLElement {
  const nav = screen.getByRole('navigation', { name: 'メニュー' })
  const button = screen
    .getAllByRole('button', { name: '投稿する' })
    .find((candidate) => !nav.contains(candidate) && candidate.textContent === '投稿する')
  if (!button) {
    throw new Error('入力欄の「投稿する」が見つかりません')
  }
  return button
}

/** 入力欄（「いまどうしてる？」） */
export function postInput(): HTMLElement {
  return screen.getByRole('textbox', { name: 'いまどうしてる？' })
}
