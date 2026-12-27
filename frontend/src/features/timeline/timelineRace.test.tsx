import { act, screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { makePost, myPost, ok } from '../../test/fixtures'
import { intersectAll } from '../../test/intersection'
import {
  openHome,
  postInput,
  postsDesc,
  serveTimeline,
  serveTimelineHeld,
  submitButton,
} from '../../test/timeline'
import { server } from '../../test/server'
import type { Post } from '../posts/postApi'

// 2026-12-27 の点検（C・G）：読み込みと、投稿・編集・削除が重なったときに、変更が消えないこと

const articles = () => screen.queryAllByRole('article')
const isNextPage = (params: URLSearchParams) => params.has('cursor')

/**
 * 7件を5件ずつ返す（テストを軽くするため、1回分を20件より少なくする）。
 * 続きの2件の読み込みを止めておく
 */
const PAGE = 5

async function openWithNextPageHeld(posts: Post[]) {
  const held = serveTimelineHeld(posts, (params, index) => isNextPage(params) && index === 1, PAGE)
  const user = await openHome()
  await screen.findByText('投稿7')
  act(() => intersectAll())
  await waitFor(() => expect(held.calls).toHaveLength(2))
  return { user, held }
}

/** 止めていた続きを返し、続きの2件が出るまで待つ（読み込みを止めたら、目印がもう一度見える所に来る） */
async function finishNextPage(release: () => void) {
  release()
  await waitFor(() => {
    act(() => intersectAll())
    expect(screen.getByText('投稿1')).toBeInTheDocument()
  })
}

function serveCreate(posts: Post[], id: number) {
  server.use(
    http.post('/api/posts', async ({ request }) => {
      const json = (await request.json()) as { body: string }
      const post = myPost(id, { body: json.body })
      posts.unshift(post)
      return HttpResponse.json(ok(post), { status: 201 })
    }),
  )
}

async function chooseMenu(user: Awaited<ReturnType<typeof openHome>>, item: '編集' | '削除') {
  const card = articles()[0]
  if (!card) {
    throw new Error('投稿がありません')
  }
  await user.click(within(card).getByRole('button', { name: 'メニュー' }))
  await user.click(screen.getByRole('menuitem', { name: item }))
}

describe('続きの読み込みと重なったとき（C）', () => {
  it('続きを読んでいる間に削除しても、読み終わったあとに消した投稿が戻らない', async () => {
    const posts = postsDesc(7, (id) => myPost(id))
    server.use(
      http.delete('/api/posts/7', () => {
        posts.shift()
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const { user, held } = await openWithNextPageHeld(posts)

    await chooseMenu(user, '削除')
    await user.click(screen.getByRole('button', { name: '削除する' }))
    await screen.findByText('投稿を削除しました')
    await finishNextPage(held.release)

    expect(screen.queryByText('投稿7')).toBeNull()
    expect(articles()).toHaveLength(6)
  })

  it('続きを読んでいる間に編集しても、読み終わったあとに元の本文に戻らない', async () => {
    const posts = postsDesc(7, (id) => myPost(id))
    server.use(
      http.put('/api/posts/7', () =>
        HttpResponse.json(ok(myPost(7, { body: '直した本文', editedAt: '2026-12-24T01:00:00Z' }))),
      ),
    )
    const { user, held } = await openWithNextPageHeld(posts)

    await chooseMenu(user, '編集')
    await user.type(screen.getByRole('textbox', { name: '本文' }), '！')
    await user.click(screen.getByRole('button', { name: '保存' }))
    await screen.findByText('投稿を編集しました')
    await finishNextPage(held.release)

    expect(articles()[0]).toHaveTextContent('直した本文')
    expect(screen.queryByText('投稿7')).toBeNull()
  })

  it('続きを読んでいる間に投稿しても、読み終わったあとに自分の投稿が消えない', async () => {
    const posts = postsDesc(7, (id) => myPost(id))
    serveCreate(posts, 100)
    const { user, held } = await openWithNextPageHeld(posts)

    await user.type(postInput(), '新しい投稿')
    await user.click(submitButton())
    await screen.findByText('投稿しました')
    await finishNextPage(held.release)

    expect(articles()[0]).toHaveTextContent('新しい投稿')
    expect(articles()).toHaveLength(8)
  })

  it('最初の読み込みの途中に投稿しても、読み終わったあとの一覧に出る（R-306）', async () => {
    const posts = postsDesc(2)
    serveCreate(posts, 100)
    const held = serveTimelineHeld(posts, (_params, index) => index === 0)
    const user = await openHome()

    await user.type(postInput(), '新しい投稿')
    await user.click(submitButton())
    await screen.findByText('投稿しました')
    held.release()

    await waitFor(() => expect(articles()).toHaveLength(3))
    expect(articles()[0]).toHaveTextContent('新しい投稿')
  })
})

describe('最新の読み直し（G・R-207）', () => {
  it('読み直しに失敗しても、今の一覧を残して「最新の投稿を読み込めませんでした」と知らせる', async () => {
    serveTimeline(postsDesc(7), PAGE)
    const user = await openHome()
    await screen.findByText('投稿7')
    act(() => intersectAll())
    await waitFor(() => expect(articles()).toHaveLength(7))

    server.use(http.get('/api/timeline', () => HttpResponse.error()))
    await user.click(screen.getByRole('tab', { name: 'すべて' }))

    expect(await screen.findByText('最新の投稿を読み込めませんでした')).toBeInTheDocument()
    expect(articles()).toHaveLength(7)
    expect(screen.queryByText('投稿を読み込めませんでした')).toBeNull()
  })

  it('読み直している間も一覧を残し、読めたら最新の1回分（本当は20件）にする', async () => {
    const posts = postsDesc(7)
    const held = serveTimelineHeld(posts, (params, index) => !isNextPage(params) && index > 0, PAGE)
    const user = await openHome()
    await screen.findByText('投稿7')
    act(() => intersectAll())
    await waitFor(() => expect(articles()).toHaveLength(7))

    posts.unshift(makePost(8))
    await user.click(screen.getByRole('tab', { name: 'すべて' }))
    expect(
      await screen.findByRole('status', { name: '最新の投稿を読み込み中' }),
    ).toBeInTheDocument()
    expect(articles()).toHaveLength(7)

    held.release()
    expect(await screen.findByText('投稿8')).toBeInTheDocument()
    expect(articles()).toHaveLength(PAGE)
    expect(screen.queryByRole('status', { name: '最新の投稿を読み込み中' })).toBeNull()
  })

  it('読み直している間に投稿しても、読み直しのあとに自分の投稿が消えない', async () => {
    const posts = postsDesc(2)
    serveCreate(posts, 100)
    const held = serveTimelineHeld(posts, (_params, index) => index === 1)
    const user = await openHome()
    await screen.findByText('投稿2')

    await user.click(screen.getByRole('tab', { name: 'すべて' }))
    await waitFor(() => expect(held.calls).toHaveLength(2))
    await user.type(postInput(), '新しい投稿')
    await user.click(submitButton())
    await screen.findByText('投稿しました')
    held.release()

    await waitFor(() => expect(held.calls).toHaveLength(3))
    await waitFor(() =>
      expect(screen.queryByRole('status', { name: '最新の投稿を読み込み中' })).toBeNull(),
    )
    expect(articles()[0]).toHaveTextContent('新しい投稿')
    expect(articles()).toHaveLength(3)
  })

  it('続きを読んでいる間に読み直しても、あとから届いた続きで、古い一覧に戻らない', async () => {
    const posts = postsDesc(7)
    const held = serveTimelineHeld(
      posts,
      (params, index) => isNextPage(params) && index === 1,
      PAGE,
    )
    const user = await openHome()
    await screen.findByText('投稿7')
    act(() => intersectAll())
    await waitFor(() => expect(held.calls).toHaveLength(2))

    posts.unshift(makePost(8))
    await user.click(screen.getByRole('tab', { name: 'すべて' }))
    expect(await screen.findByText('投稿8')).toBeInTheDocument()
    await finishNextPage(held.release)

    // 読み直した一覧（8〜4）の続き（3〜1）を読む。古い一覧（7〜1）で上書きされると、投稿8が消える
    expect(screen.getByText('投稿8')).toBeInTheDocument()
    expect(articles()).toHaveLength(8)
  })

  it('読み直している間に、もう一度押しても、重ねて読まない', async () => {
    const held = serveTimelineHeld(
      postsDesc(2),
      (params, index) => !isNextPage(params) && index > 0,
    )
    const user = await openHome()
    await screen.findByText('投稿2')

    await user.click(screen.getByRole('tab', { name: 'すべて' }))
    await waitFor(() => expect(held.calls).toHaveLength(2))
    await user.click(screen.getByRole('tab', { name: 'すべて' }))
    held.release()
    await waitFor(() =>
      expect(screen.queryByRole('status', { name: '最新の投稿を読み込み中' })).toBeNull(),
    )

    expect(held.calls).toHaveLength(2)
  })
})
