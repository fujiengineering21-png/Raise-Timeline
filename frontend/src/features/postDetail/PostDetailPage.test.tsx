import { screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { fail, makePost, myPost, ok } from '../../test/fixtures'
import { openDetail, servePost, serveComments } from '../../test/postDetail'
import { server } from '../../test/server'
import { openHome, serveTimeline } from '../../test/timeline'
import { POST_NOT_FOUND } from './PostDetailPage'

// S-04 投稿詳細画面（画面設計 3.5・機能定義書 03 の R-310・02 の R-211）

const location = () => screen.getByTestId('location')
const postCard = () => screen.getByRole('article', { name: /さんの投稿$/ })

describe('S-04 投稿詳細：見せ方', () => {
  it('上に「戻る」と「投稿」、投稿（日時を全部）、入力欄、「コメント」を出す', async () => {
    servePost(makePost(1, { body: '詳細の本文', createdAt: '2020-12-24T00:00:00Z' }))
    serveComments([])
    await openDetail()

    expect(await screen.findByText('詳細の本文')).toBeInTheDocument()
    expect(document.title).toBe('投稿 / Raise Timeline')
    expect(screen.getByRole('button', { name: '戻る' })).toBeInTheDocument()
    // 詳細では、時間を名前の横に出さず、本文の下に日時を全部出す
    expect(within(postCard()).getByText('2020年12月24日 09:00')).toBeInTheDocument()
    expect(within(postCard()).queryByRole('link', { name: /投稿の詳細を開く/ })).toBeNull()
    expect(screen.getByRole('textbox', { name: '返信を書く' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '返信する' })).toBeDisabled()
    expect(screen.getByRole('heading', { name: 'コメント' })).toBeInTheDocument()
  })

  it('吹き出しから来たら（?focus=comment）、コメントの入力欄に移る（R-502）', async () => {
    servePost(makePost(1))
    serveComments([])
    await openDetail('/posts/1?focus=comment')

    await waitFor(() => expect(screen.getByRole('textbox', { name: '返信を書く' })).toHaveFocus())
  })

  it('詳細で吹き出しを押すと、住所を変えずに、何度でも入力欄に移る（レビュー L5）', async () => {
    serveTimeline([makePost(1)])
    servePost(makePost(1))
    serveComments([])
    const user = await openHome()
    await user.click(await screen.findByText('投稿1'))
    await screen.findByRole('heading', { name: '投稿' })
    const input = screen.getByRole('textbox', { name: '返信を書く' })
    const bubble = () => within(postCard()).getByRole('link', { name: 'コメント 0件' })

    await user.click(bubble())
    expect(input).toHaveFocus()
    expect(location()).toHaveTextContent(/^\/posts\/1$/)

    // 入力欄から離れて、もう一度押しても移る
    await user.click(screen.getByRole('heading', { name: 'コメント' }))
    expect(input).not.toHaveFocus()
    await user.click(bubble())
    expect(input).toHaveFocus()

    // 住所を積み重ねていないので、「戻る」1回でタイムラインへ戻る
    await user.click(screen.getByRole('button', { name: '戻る' }))
    expect(location()).toHaveTextContent(/^\/$/)
  })

  it('枠を押しても、どこへも移らない', async () => {
    servePost(makePost(1))
    serveComments([])
    const user = await openDetail()

    await user.click(await screen.findByText('投稿1'))
    expect(location()).toHaveTextContent('/posts/1')
  })

  it('いいねできる（タイムラインと同じボタン）', async () => {
    servePost(makePost(1, { likeCount: 4 }))
    serveComments([])
    server.use(
      http.post('/api/posts/1/like', () => HttpResponse.json(ok({ liked: true, likeCount: 5 }))),
    )
    const user = await openDetail()
    await screen.findByText('投稿1')

    await user.click(screen.getByRole('button', { name: 'いいね 4件' }))
    expect(await screen.findByRole('button', { name: 'いいね 5件' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })
})

describe('S-04 投稿詳細：戻る', () => {
  it('タイムラインから来たら、タイムラインへ戻る', async () => {
    serveTimeline([makePost(1)])
    servePost(makePost(1))
    serveComments([])
    const user = await openHome()

    await user.click(await screen.findByText('投稿1'))
    await user.click(await screen.findByRole('button', { name: '戻る' }))
    expect(location()).toHaveTextContent(/^\/$/)
  })

  it('住所を直接開いたときは、タイムラインへ移る', async () => {
    servePost(makePost(1))
    serveComments([])
    const user = await openDetail()

    await user.click(screen.getByRole('button', { name: '戻る' }))
    expect(location()).toHaveTextContent(/^\/$/)
  })
})

describe('S-04 投稿詳細：読めないとき', () => {
  it('ない投稿は、決めた文とホームへのリンクを出す（R-211）', async () => {
    servePost(null)
    serveComments([])
    const user = await openDetail()

    expect(await screen.findByText(POST_NOT_FOUND)).toBeInTheDocument()
    await user.click(screen.getByRole('link', { name: 'ホームへ戻る' }))
    expect(location()).toHaveTextContent(/^\/$/)
  })

  it.each(['abc', '0', '-1', '1.5'])(
    '住所の番号が正しくない（%s）ときは、読まずに同じ文を出す',
    async (raw) => {
      const post = servePost(makePost(1))
      await openDetail(`/posts/${raw}`)

      expect(screen.getByText(POST_NOT_FOUND)).toBeInTheDocument()
      expect(post.calls).toBe(0)
    },
  )

  it('読めなかったら「投稿を読み込めませんでした」。押し直すと、もう一度読む', async () => {
    let calls = 0
    server.use(
      http.get('/api/posts/1', () => {
        calls += 1
        return calls === 1 ? HttpResponse.error() : HttpResponse.json(ok(makePost(1)))
      }),
    )
    serveComments([])
    const user = await openDetail()

    await user.click(await screen.findByRole('button', { name: 'もう一度読み込む' }))
    expect(screen.queryByText('投稿を読み込めませんでした')).toBeNull()
    expect(await screen.findByText('投稿1')).toBeInTheDocument()
  })
})

describe('S-04 投稿詳細：自分の投稿の編集・削除', () => {
  it('編集すると、この画面の投稿を入れ替えて「投稿を編集しました」', async () => {
    servePost(myPost(1, { body: '前の本文' }))
    serveComments([])
    server.use(
      http.put('/api/posts/1', () =>
        HttpResponse.json(ok(myPost(1, { body: '直した本文', editedAt: '2026-12-24T01:00:00Z' }))),
      ),
    )
    const user = await openDetail()
    await screen.findByText('前の本文')

    await user.click(within(postCard()).getByRole('button', { name: 'メニュー' }))
    await user.click(screen.getByRole('menuitem', { name: '編集' }))
    await user.type(screen.getByRole('textbox', { name: '本文' }), '！')
    await user.click(screen.getByRole('button', { name: '保存' }))

    expect(await screen.findByText('直した本文')).toBeInTheDocument()
    expect(screen.getByText('投稿を編集しました')).toBeInTheDocument()
  })

  it('削除すると、タイムラインへ戻って「投稿を削除しました」（R-310）', async () => {
    servePost(myPost(1))
    serveComments([])
    serveTimeline([])
    server.use(http.delete('/api/posts/1', () => new HttpResponse(null, { status: 204 })))
    const user = await openDetail()
    await screen.findByText('投稿1')

    await user.click(within(postCard()).getByRole('button', { name: 'メニュー' }))
    await user.click(screen.getByRole('menuitem', { name: '削除' }))
    await user.click(screen.getByRole('button', { name: '削除する' }))

    await waitFor(() => expect(location()).toHaveTextContent(/^\/$/))
    expect(screen.getByText('投稿を削除しました')).toBeInTheDocument()
  })

  it('消すときに、もうなかったら（404）、サーバーの文を出してタイムラインへ戻る', async () => {
    servePost(myPost(1))
    serveComments([])
    serveTimeline([])
    server.use(
      http.delete('/api/posts/1', () =>
        HttpResponse.json(fail('NOT_FOUND', POST_NOT_FOUND), { status: 404 }),
      ),
    )
    const user = await openDetail()
    await screen.findByText('投稿1')

    await user.click(within(postCard()).getByRole('button', { name: 'メニュー' }))
    await user.click(screen.getByRole('menuitem', { name: '削除' }))
    await user.click(screen.getByRole('button', { name: '削除する' }))

    await waitFor(() => expect(location()).toHaveTextContent(/^\/$/))
    expect(screen.getByText(POST_NOT_FOUND)).toBeInTheDocument()
  })

  it('消せなかったら（通信の失敗）、この画面に残って知らせる', async () => {
    servePost(myPost(1))
    serveComments([])
    server.use(http.delete('/api/posts/1', () => HttpResponse.error()))
    const user = await openDetail()
    await screen.findByText('投稿1')

    await user.click(within(postCard()).getByRole('button', { name: 'メニュー' }))
    await user.click(screen.getByRole('menuitem', { name: '削除' }))
    await user.click(screen.getByRole('button', { name: '削除する' }))

    expect(
      await screen.findByText('削除できませんでした。もう一度お試しください'),
    ).toBeInTheDocument()
    expect(location()).toHaveTextContent('/posts/1')
  })
})
