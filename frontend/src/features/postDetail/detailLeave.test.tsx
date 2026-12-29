import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { refreshSession } from '../../api/client'
import { ACCOUNT_SWITCHED } from '../../lib/messages'
import { authResponse, fail, jiro, makePost, myPost, ok } from '../../test/fixtures'
import { makeGate } from '../../test/gate'
import { renderApp } from '../../test/renderApp'
import { server } from '../../test/server'
import { serveComments } from '../../test/postDetail'
import { openHome, serveTimeline } from '../../test/timeline'
import { POST_NOT_FOUND } from './PostDetailPage'

// 投稿詳細で、自分の投稿を消す・直している途中に、人が替わった・画面を離れたとき
// （2026-12-29 のレビュー L3）

const location = () => screen.getByTestId('location')
const postCard = () => screen.getByRole('article', { name: /さんの投稿$/ })

/** 返事を処理しきるまで少し待つ（「出ないこと」「移らないこと」を確かめる前に） */
async function settle() {
  await act(() => new Promise((resolve) => setTimeout(resolve, 50)))
}

/** 投稿1は自分（太郎）の投稿、ほかは他の人の投稿 */
function servePosts() {
  server.use(
    http.get('/api/posts/:id', ({ params }) =>
      HttpResponse.json(ok(params.id === '1' ? myPost(1) : makePost(Number(params.id)))),
    ),
  )
  serveComments([])
}

/** 開いたときの出し直しは太郎、そのあとの出し直しは次郎になる */
function serveSwitchToJiro() {
  let refreshes = 0
  server.use(
    http.post('/api/auth/refresh', () => {
      refreshes += 1
      return HttpResponse.json(
        ok(refreshes === 1 ? authResponse('access-taro') : authResponse('access-jiro', jiro)),
      )
    }),
  )
}

/** method の /api/posts/1 の返事を、gate が開くまで止める */
function holdPostRequest(method: 'delete' | 'put', answer: () => Response) {
  const gate = makeGate()
  let answered = false
  server.use(
    http[method]('/api/posts/1', async () => {
      await gate.wait
      answered = true
      return answer()
    }),
  )
  return { gate, answered: () => answered }
}

async function chooseDelete(user: ReturnType<typeof userEvent.setup>) {
  await user.click(within(postCard()).getByRole('button', { name: 'メニュー' }))
  await user.click(screen.getByRole('menuitem', { name: '削除' }))
  await user.click(screen.getByRole('button', { name: '削除する' }))
}

async function switchToJiro() {
  await act(async () => {
    await refreshSession()
  })
  await screen.findByText(ACCOUNT_SWITCHED)
}

describe('消している途中に、人が替わったとき', () => {
  it('消せても、次の人をタイムラインへ移さず、知らせない', async () => {
    serveSwitchToJiro()
    servePosts()
    const remove = holdPostRequest('delete', () => new HttpResponse(null, { status: 204 }))
    const user = userEvent.setup()
    renderApp('/posts/1')
    await screen.findByText('投稿1')

    await chooseDelete(user)
    await switchToJiro()
    remove.gate.open()
    await waitFor(() => expect(remove.answered()).toBe(true))
    await settle()

    expect(location()).toHaveTextContent('/posts/1')
    expect(screen.queryByText('投稿を削除しました')).toBeNull()
  })

  it('消せなかった（500）ときも、次の人に「削除できませんでした」を出さない（再レビュー L1）', async () => {
    serveSwitchToJiro()
    servePosts()
    const remove = holdPostRequest('delete', () =>
      HttpResponse.json(fail('INTERNAL_ERROR', '不具合'), { status: 500 }),
    )
    const user = userEvent.setup()
    renderApp('/posts/1')
    await screen.findByText('投稿1')

    await chooseDelete(user)
    await switchToJiro()
    remove.gate.open()
    await waitFor(() => expect(remove.answered()).toBe(true))
    await settle()

    expect(screen.queryByText('削除できませんでした。もう一度お試しください')).toBeNull()
    expect(location()).toHaveTextContent('/posts/1')
  })

  it('直している途中に投稿がなくなっても（404）、次の人を移さず、知らせない', async () => {
    serveSwitchToJiro()
    servePosts()
    const edit = holdPostRequest('put', () =>
      HttpResponse.json(fail('NOT_FOUND', POST_NOT_FOUND), { status: 404 }),
    )
    const user = userEvent.setup()
    renderApp('/posts/1')
    await screen.findByText('投稿1')

    await user.click(within(postCard()).getByRole('button', { name: 'メニュー' }))
    await user.click(screen.getByRole('menuitem', { name: '編集' }))
    await user.type(screen.getByRole('textbox', { name: '本文' }), '！')
    await user.click(screen.getByRole('button', { name: '保存' }))
    await switchToJiro()
    edit.gate.open()
    await waitFor(() => expect(edit.answered()).toBe(true))
    await settle()

    expect(location()).toHaveTextContent('/posts/1')
    expect(screen.queryByText(POST_NOT_FOUND)).toBeNull()
  })
})

describe('消している途中に、画面を離れたとき', () => {
  it('タイムラインへ戻っていたら、消した投稿を一覧から外して知らせる', async () => {
    serveTimeline([makePost(2), myPost(1)])
    servePosts()
    const remove = holdPostRequest('delete', () => new HttpResponse(null, { status: 204 }))
    const user = await openHome()
    await user.click(await screen.findByText('投稿1'))
    await screen.findByRole('heading', { name: '投稿' })

    await chooseDelete(user)
    await user.click(screen.getByRole('button', { name: '戻る' }))
    // サーバーではまだ消えていないので、戻った一覧には出る
    expect(await screen.findByText('投稿1')).toBeInTheDocument()
    remove.gate.open()

    expect(await screen.findByText('投稿を削除しました')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByText('投稿1')).toBeNull())
    expect(screen.getByText('投稿2')).toBeInTheDocument()
    expect(location()).toHaveTextContent(/^\/$/)
  })

  it('別の投稿を開いていたら、タイムラインへ移さない', async () => {
    serveTimeline([makePost(2), myPost(1)])
    servePosts()
    const remove = holdPostRequest('delete', () => new HttpResponse(null, { status: 204 }))
    const user = await openHome()
    await user.click(await screen.findByText('投稿1'))
    await screen.findByRole('heading', { name: '投稿' })

    await chooseDelete(user)
    await user.click(screen.getByRole('button', { name: '戻る' }))
    await user.click(await screen.findByText('投稿2'))
    await waitFor(() => expect(location()).toHaveTextContent('/posts/2'))
    remove.gate.open()
    await waitFor(() => expect(remove.answered()).toBe(true))
    await settle()

    expect(location()).toHaveTextContent('/posts/2')
    expect(screen.getByText('投稿を削除しました')).toBeInTheDocument()
  })
})
