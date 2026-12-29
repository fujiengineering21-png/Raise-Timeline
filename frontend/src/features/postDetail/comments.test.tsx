import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { refreshSession } from '../../api/client'
import { ACCOUNT_SWITCHED } from '../../lib/messages'
import { authResponse, fail, jiro, makeComment, makePost, myComment, ok } from '../../test/fixtures'
import { makeGate } from '../../test/gate'
import { intersectAll } from '../../test/intersection'
import {
  commentInput,
  commentsAsc,
  openDetail,
  serveComments,
  servePost,
} from '../../test/postDetail'
import { renderApp } from '../../test/renderApp'
import { server } from '../../test/server'

// 機能定義書 05（コメント）：R-504〜R-508・6章

const commentArticles = () => screen.queryAllByRole('article', { name: /さんのコメント$/ })
const commentCount = (count: number) => screen.getByRole('link', { name: `コメント ${count}件` })
const replyButton = () => screen.getByRole('button', { name: '返信する' })

/** 返事を処理しきるまで少し待つ（「出ないこと」を確かめる前に） */
async function settle() {
  await act(() => new Promise((resolve) => setTimeout(resolve, 50)))
}

/** POST /api/posts/1/comments の作り物 */
function serveCreate(answer: () => Response | Promise<Response>) {
  const bodies: unknown[] = []
  server.use(
    http.post('/api/posts/1/comments', async ({ request }) => {
      bodies.push(await request.json())
      return answer()
    }),
  )
  return bodies
}

const created = (id: number, body: string, count: number) => () =>
  HttpResponse.json(ok({ comment: myComment(id, { body }), commentCount: count }), {
    status: 201,
  })

describe('コメントの一覧（R-504・R-505）', () => {
  it('古い順に、アイコン・表示名・@ID・時間・本文を出す', async () => {
    servePost(makePost(1, { commentCount: 2 }))
    serveComments([
      makeComment(1, { body: '最初のコメント', createdAt: '2020-12-24T00:00:00Z' }),
      makeComment(2, { body: '次のコメント' }),
    ])
    await openDetail()

    await screen.findByText('最初のコメント')
    const [first, second] = commentArticles()
    expect(first).toHaveTextContent('最初のコメント')
    expect(second).toHaveTextContent('次のコメント')
    expect(within(first).getByText('@jiro')).toBeInTheDocument()
    expect(within(first).getByText('2020年12月24日')).toHaveAttribute(
      'title',
      '2020年12月24日 09:00',
    )
  })

  it('https:// はリンクにし、HTML は文字のまま出す（R-510）', async () => {
    servePost(makePost(1))
    serveComments([makeComment(1, { body: '見て https://example.com と <b>太字</b>' })])
    await openDetail()

    expect(await screen.findByRole('link', { name: 'https://example.com' })).toHaveAttribute(
      'target',
      '_blank',
    )
    expect(screen.getByText('<b>太字</b>', { exact: false })).toBeInTheDocument()
  })

  it('1件もなければ、最初のコメントを促す', async () => {
    servePost(makePost(1))
    serveComments([])
    await openDetail()

    expect(
      await screen.findByText('まだコメントはありません。最初のコメントを書いてみましょう'),
    ).toBeInTheDocument()
  })

  it('20件ずつ読み、下まで来たら続きを読む（cursor は最後の ID）', async () => {
    servePost(makePost(1, { commentCount: 25 }))
    const calls = serveComments(commentsAsc(25))
    await openDetail()

    await screen.findByText('コメント20')
    expect(screen.queryByText('コメント21')).toBeNull()
    act(() => intersectAll())

    expect(await screen.findByText('コメント25')).toBeInTheDocument()
    expect(calls[1]?.get('cursor')).toBe('20')
    expect(commentArticles()).toHaveLength(25)
  })

  it('読めなかったら「コメントを読み込めませんでした」。押し直すと読む', async () => {
    servePost(makePost(1))
    let calls = 0
    server.use(
      http.get('/api/posts/1/comments', () => {
        calls += 1
        return calls === 1
          ? HttpResponse.error()
          : HttpResponse.json(ok({ items: [makeComment(1)], nextCursor: null }))
      }),
    )
    const user = await openDetail()

    expect(await screen.findByText('コメントを読み込めませんでした')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'もう一度読み込む' }))
    expect(await screen.findByText('コメント1')).toBeInTheDocument()
  })

  it('続きが読めなかったら「続きを読み込めませんでした」。押し直すと読む', async () => {
    servePost(makePost(1))
    let failNext = true
    const comments = commentsAsc(21)
    server.use(
      http.get('/api/posts/1/comments', ({ request }) => {
        const cursor = new URL(request.url).searchParams.get('cursor')
        if (cursor === null) {
          return HttpResponse.json(ok({ items: comments.slice(0, 20), nextCursor: 20 }))
        }
        if (failNext) {
          failNext = false
          return HttpResponse.error()
        }
        return HttpResponse.json(ok({ items: comments.slice(20), nextCursor: null }))
      }),
    )
    const user = await openDetail()
    await screen.findByText('コメント20')

    act(() => intersectAll())
    expect(await screen.findByText('続きを読み込めませんでした')).toBeInTheDocument()
    expect(screen.getByText('コメント20')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'もう一度読み込む' }))
    expect(await screen.findByText('コメント21')).toBeInTheDocument()
  })
})

describe('コメントを書く（R-506）', () => {
  it('一覧を最後まで読んでいれば、いちばん下に足し、数を返事の値にする', async () => {
    servePost(makePost(1, { commentCount: 1 }))
    serveComments([makeComment(1)])
    const bodies = serveCreate(created(2, '書いたコメント', 2))
    const user = await openDetail()
    await screen.findByText('コメント1')

    await user.type(commentInput(), '  書いたコメント  ')
    await user.click(replyButton())

    expect(await screen.findByText('書いたコメント')).toBeInTheDocument()
    expect(commentArticles().at(-1)).toHaveTextContent('書いたコメント')
    expect(commentCount(2)).toBeInTheDocument()
    expect(screen.getByText('コメントしました')).toBeInTheDocument()
    expect(commentInput()).toHaveValue('')
    // 前後の空白は取り除いて送る（05 の5章）
    expect(bodies).toEqual([{ body: '書いたコメント' }])
    // 自分のコメントには「…」メニューが出る
    expect(
      within(commentArticles().at(-1)!).getByRole('button', { name: 'メニュー' }),
    ).toBeInTheDocument()
  })

  it('一覧を途中までしか読んでいなければ、足さない（下まで読むと出る）', async () => {
    servePost(makePost(1, { commentCount: 25 }))
    const comments = commentsAsc(25)
    serveComments(comments)
    serveCreate(() => {
      comments.push(myComment(26, { body: '書いたコメント' }))
      return created(26, '書いたコメント', 26)()
    })
    const user = await openDetail()
    await screen.findByText('コメント20')

    await user.type(commentInput(), '書いたコメント')
    await user.click(replyButton())
    await screen.findByText('コメントしました')
    expect(screen.queryByText('書いたコメント')).toBeNull()
    expect(commentCount(26)).toBeInTheDocument()

    act(() => intersectAll())
    expect(await screen.findByText('書いたコメント')).toBeInTheDocument()
    expect(screen.getAllByText('書いたコメント')).toHaveLength(1)
  })

  it('一覧を読んでいる最中に書いたら、読み直して、書いたコメントも出す（レビュー L6）', async () => {
    servePost(makePost(1, { commentCount: 1 }))
    const comments = [makeComment(1)]
    // 最初の読み込みは、書く前の中身のまま止める（書いたコメントが入っていない）
    const gate = makeGate()
    let reads = 0
    server.use(
      http.get('/api/posts/1/comments', async () => {
        reads += 1
        const items = [...comments]
        if (reads === 1) {
          await gate.wait
        }
        return HttpResponse.json(ok({ items, nextCursor: null }))
      }),
    )
    serveCreate(() => {
      comments.push(myComment(2, { body: '書いたコメント' }))
      return created(2, '書いたコメント', 2)()
    })
    const user = await openDetail()
    await screen.findByText('投稿1')

    await user.type(commentInput(), '書いたコメント')
    await user.click(replyButton())
    await screen.findByText('コメントしました')
    gate.open()

    expect(await screen.findByText('書いたコメント')).toBeInTheDocument()
    expect(screen.getByText('コメント1')).toBeInTheDocument()
    expect(screen.getAllByText('書いたコメント')).toHaveLength(1)
  })

  it('281字は「返信する」を押せない。280字なら押せる（AC-504）', async () => {
    servePost(makePost(1))
    serveComments([])
    const user = await openDetail()
    await screen.findByText('まだコメントはありません。最初のコメントを書いてみましょう')

    await user.click(commentInput())
    await user.paste('あ'.repeat(281))
    expect(replyButton()).toBeDisabled()
    await user.keyboard('{Backspace}')
    expect(replyButton()).toBeEnabled()
  })

  it.each([
    [
      '投稿がもうない（404）',
      () =>
        HttpResponse.json(
          fail('NOT_FOUND', 'この投稿は見つかりません。削除された可能性があります'),
          { status: 404 },
        ),
      'この投稿は見つかりません。削除された可能性があります',
    ],
    [
      'サーバーで弾かれた（400）',
      () =>
        HttpResponse.json(
          fail('VALIDATION_ERROR', '入力に誤りがあります', {
            body: 'コメントは1〜280字で入力してください',
          }),
          { status: 400 },
        ),
      'コメントは1〜280字で入力してください',
    ],
    ['通信の失敗', () => HttpResponse.error(), 'コメントできませんでした。もう一度お試しください'],
    [
      'サーバーの不具合（500）',
      () => HttpResponse.json(fail('INTERNAL_ERROR', '不具合'), { status: 500 }),
      'コメントできませんでした。もう一度お試しください',
    ],
  ])('%s：入力欄の下に文を出し、書いたコメントは消さない', async (_name, answer, message) => {
    servePost(makePost(1))
    serveComments([])
    serveCreate(answer)
    const user = await openDetail()
    await screen.findByText('まだコメントはありません。最初のコメントを書いてみましょう')

    await user.type(commentInput(), '残すコメント')
    await user.click(replyButton())

    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(commentInput()).toHaveValue('残すコメント')
    expect(screen.queryByText('コメントしました')).toBeNull()
  })
})

describe('コメントを削除する（R-507・R-508）', () => {
  async function openWithMyComment() {
    servePost(makePost(1, { commentCount: 2 }))
    serveComments([makeComment(1), myComment(2, { body: '自分のコメント' })])
    const user = await openDetail()
    await screen.findByText('自分のコメント')
    return user
  }

  async function chooseDelete(user: Awaited<ReturnType<typeof openDetail>>) {
    const mine = screen.getByRole('article', { name: '太郎さんのコメント' })
    await user.click(within(mine).getByRole('button', { name: 'メニュー' }))
    // コメントは編集できない（R-509）。メニューは「削除」だけ
    expect(screen.queryByRole('menuitem', { name: '編集' })).toBeNull()
    await user.click(screen.getByRole('menuitem', { name: '削除' }))
  }

  it('他の人のコメントには「…」メニューを出さない（AC-506）', async () => {
    await openWithMyComment()

    const others = screen.getByRole('article', { name: '次郎さんのコメント' })
    expect(within(others).queryByRole('button', { name: 'メニュー' })).toBeNull()
  })

  it('確かめてから消し、一覧から外して、数を返事の値にする', async () => {
    const user = await openWithMyComment()
    server.use(http.delete('/api/comments/2', () => HttpResponse.json(ok({ commentCount: 1 }))))

    await chooseDelete(user)
    expect(screen.getByRole('alertdialog')).toHaveTextContent(
      'このコメントを削除しますか？元に戻せません',
    )
    await user.click(screen.getByRole('button', { name: '削除する' }))

    await waitFor(() => expect(screen.queryByText('自分のコメント')).toBeNull())
    expect(commentCount(1)).toBeInTheDocument()
    expect(screen.getByText('コメントを削除しました')).toBeInTheDocument()
  })

  it('「キャンセル」なら消さない', async () => {
    const user = await openWithMyComment()
    let deleted = false
    server.use(
      http.delete('/api/comments/2', () => {
        deleted = true
        return HttpResponse.json(ok({ commentCount: 1 }))
      }),
    )

    await chooseDelete(user)
    await user.click(screen.getByRole('button', { name: 'キャンセル' }))
    await settle()

    expect(deleted).toBe(false)
    expect(screen.getByText('自分のコメント')).toBeInTheDocument()
  })

  it('もうなかったら（404）、黙って一覧から外し、数は投稿を読み直して合わせる', async () => {
    let postReads = 0
    server.use(
      http.get('/api/posts/1', () => {
        postReads += 1
        return HttpResponse.json(ok(makePost(1, { commentCount: postReads === 1 ? 2 : 1 })))
      }),
    )
    serveComments([makeComment(1), myComment(2, { body: '自分のコメント' })])
    server.use(
      http.delete('/api/comments/2', () =>
        HttpResponse.json(fail('NOT_FOUND', 'このコメントは見つかりません'), { status: 404 }),
      ),
    )
    const user = await openDetail()
    await screen.findByText('自分のコメント')

    await chooseDelete(user)
    await user.click(screen.getByRole('button', { name: '削除する' }))

    await waitFor(() => expect(screen.queryByText('自分のコメント')).toBeNull())
    expect(await screen.findByRole('link', { name: 'コメント 1件' })).toBeInTheDocument()
    expect(screen.queryByText('このコメントは見つかりません')).toBeNull()
    expect(screen.queryByText('コメントを削除しました')).toBeNull()
  })

  it.each([
    [
      '他の人のコメント（403）',
      () => HttpResponse.json(fail('FORBIDDEN', 'この操作はできません'), { status: 403 }),
      'この操作はできません',
    ],
    ['通信の失敗', () => HttpResponse.error(), '削除できませんでした。もう一度お試しください'],
  ])('%s：消さずに残し、知らせる', async (_name, answer, message) => {
    const user = await openWithMyComment()
    server.use(http.delete('/api/comments/2', answer))

    await chooseDelete(user)
    await user.click(screen.getByRole('button', { name: '削除する' }))

    expect(await screen.findByText(message)).toBeInTheDocument()
    expect(screen.getByText('自分のコメント')).toBeInTheDocument()
    expect(commentCount(2)).toBeInTheDocument()
  })
})

describe('送っている途中で人が替わったとき', () => {
  it('前の人のコメントを、次の人の一覧に入れず、お知らせも出さない', async () => {
    let refreshes = 0
    server.use(
      http.post('/api/auth/refresh', () => {
        refreshes += 1
        return HttpResponse.json(
          ok(refreshes <= 1 ? authResponse('access-taro') : authResponse('access-jiro', jiro)),
        )
      }),
    )
    servePost(makePost(1, { commentCount: 0 }))
    serveComments([])
    const gate = makeGate()
    let answered = false
    serveCreate(async () => {
      await gate.wait
      answered = true
      return created(5, '太郎のコメント', 1)()
    })
    const user = userEvent.setup()
    renderApp('/posts/1')
    await screen.findByText('まだコメントはありません。最初のコメントを書いてみましょう')

    await user.type(commentInput(), '太郎のコメント')
    await user.click(replyButton())
    await act(async () => {
      await refreshSession()
    })
    await screen.findByText(ACCOUNT_SWITCHED)
    gate.open()
    await waitFor(() => expect(answered).toBe(true))
    await settle()

    expect(screen.queryByText('太郎のコメント')).toBeNull()
    expect(screen.queryByText('コメントしました')).toBeNull()
    expect(commentCount(0)).toBeInTheDocument()
  })
})
