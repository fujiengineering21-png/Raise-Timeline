import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { refreshSession } from '../../api/client'
import { ACCOUNT_SWITCHED } from '../../lib/messages'
import { authResponse, fail, jiro, makePost, myPost, ok, taro } from '../../test/fixtures'
import { makeGate } from '../../test/gate'
import { intersectAll } from '../../test/intersection'
import { renderApp } from '../../test/renderApp'
import { server } from '../../test/server'
import {
  openHome,
  postInput,
  postsDesc,
  serveTimelineHeld,
  submitButton,
} from '../../test/timeline'
import { RELOAD_FAILED } from './useTimelineReload'

// 2026-12-27 の点検（HIGH-1・HIGH-2・MEDIUM-1・LOW-1）：
// 読み直しや送信の途中で、人やタブが替わったときに、前の人・前のタブのものを書き込まないこと

const LOADING_LATEST = '最新の投稿を読み込み中'
const tab = (name: 'すべて' | 'フォロー中') => screen.getByRole('tab', { name })
const spinner = () => screen.queryByRole('status', { name: LOADING_LATEST })

/** 返事を処理しきるまで少し待つ（「出ないこと」を確かめる前に） */
async function settle() {
  await act(() => new Promise((resolve) => setTimeout(resolve, 50)))
}

// ---- 人が替わる（ほかのタブで次郎がログインした） ----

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

const asJiro = (request: Request) => request.headers.get('Authorization') === 'Bearer access-jiro'

/** 次郎が見る一覧（太郎の投稿も、次郎には「ほかの人の投稿」として届く） */
const jiroFeed = () =>
  ok({
    items: [
      makePost(2, { body: '次郎が見る一覧' }),
      makePost(1, {
        author: { id: taro.id, handle: taro.handle, displayName: taro.displayName, iconUrl: null },
        body: '太郎の前の投稿',
      }),
    ],
    nextCursor: null,
  })

const taroFeed = () => ok({ items: [myPost(1, { body: '太郎の前の投稿' })], nextCursor: null })

/**
 * GET /api/timeline の作り物。太郎の2回目（読み直し）だけ、gate が開くまで返事を止める。
 * fails なら、止めたあとに失敗を返す
 */
function serveTaroReloadHeld(fails = false) {
  const gate = makeGate()
  let taroCalls = 0
  server.use(
    http.get('/api/timeline', async ({ request }) => {
      if (asJiro(request)) {
        return HttpResponse.json(jiroFeed())
      }
      taroCalls += 1
      if (taroCalls === 2) {
        await gate.wait
        if (fails) {
          return HttpResponse.error()
        }
        return HttpResponse.json(
          ok({ items: [myPost(9, { body: '太郎が読み直した一覧' })], nextCursor: null }),
        )
      }
      return HttpResponse.json(taroFeed())
    }),
  )
  return { gate, reloadStarted: () => taroCalls >= 2 }
}

async function openAsTaro() {
  const user = userEvent.setup()
  renderApp('/')
  await screen.findByText('太郎の前の投稿')
  return user
}

/** 裏の出し直し（30秒ごとの確認などで起きる）で、次郎に替わる */
async function switchToJiro() {
  await act(async () => {
    await refreshSession()
  })
  await screen.findByText(ACCOUNT_SWITCHED)
  await screen.findByText('次郎が見る一覧')
}

function expectJiroScreen() {
  expect(screen.getByText('次郎が見る一覧')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'メニュー' })).toBeNull()
}

describe('読み直しの途中で人が替わったとき（HIGH-1）', () => {
  it('前の人の読み直しの結果を、次の人の一覧に書き込まない（「…」も出さない）', async () => {
    serveSwitchToJiro()
    const feeds = serveTaroReloadHeld()
    const user = await openAsTaro()

    await user.click(tab('すべて'))
    await waitFor(() => expect(feeds.reloadStarted()).toBe(true))
    await switchToJiro()
    feeds.gate.open()
    await settle()

    expect(screen.queryByText('太郎が読み直した一覧')).toBeNull()
    expectJiroScreen()
  })

  it('前の人の読み直しが失敗しても、次の人に「読み込めませんでした」を出さない', async () => {
    serveSwitchToJiro()
    const feeds = serveTaroReloadHeld(true)
    const user = await openAsTaro()

    await user.click(tab('すべて'))
    await waitFor(() => expect(feeds.reloadStarted()).toBe(true))
    await switchToJiro()
    feeds.gate.open()
    await settle()

    expect(screen.queryByText(RELOAD_FAILED)).toBeNull()
    expectJiroScreen()
  })
})

describe('送っている途中で人が替わったとき（LOW-1）', () => {
  it('投稿：前の人の投稿を、次の人の一覧に入れない', async () => {
    serveSwitchToJiro()
    serveTaroReloadHeld()
    const gate = makeGate()
    let answered = false
    server.use(
      http.post('/api/posts', async () => {
        await gate.wait
        answered = true
        return HttpResponse.json(ok(myPost(3, { body: '太郎の新しい投稿' })), { status: 201 })
      }),
    )
    const user = await openAsTaro()

    await user.type(postInput(), '太郎の新しい投稿')
    await user.click(submitButton())
    await switchToJiro()
    gate.open()
    await waitFor(() => expect(answered).toBe(true))
    await settle()

    expect(screen.queryByText('太郎の新しい投稿')).toBeNull()
    expect(screen.queryByText('投稿しました')).toBeNull()
    expectJiroScreen()
  })

  it('編集：前の人の保存の結果で、次の人の一覧を書き換えない', async () => {
    serveSwitchToJiro()
    serveTaroReloadHeld()
    const gate = makeGate()
    let answered = false
    server.use(
      http.put('/api/posts/1', async () => {
        await gate.wait
        answered = true
        return HttpResponse.json(
          ok(myPost(1, { body: '太郎が直した本文', editedAt: '2026-12-24T01:00:00Z' })),
        )
      }),
    )
    const user = await openAsTaro()

    await user.click(within(screen.getByRole('article')).getByRole('button', { name: 'メニュー' }))
    await user.click(screen.getByRole('menuitem', { name: '編集' }))
    await user.type(screen.getByRole('textbox', { name: '本文' }), '！')
    await user.click(screen.getByRole('button', { name: '保存' }))
    await switchToJiro()
    gate.open()
    await waitFor(() => expect(answered).toBe(true))
    await settle()

    expect(screen.queryByText('太郎が直した本文')).toBeNull()
    expect(screen.getByText('太郎の前の投稿')).toBeInTheDocument()
    expectJiroScreen()
  })

  it.each([
    ['消せた', () => new HttpResponse(null, { status: 204 }), '投稿を削除しました'],
    [
      '消せなかった（500）',
      () => HttpResponse.json(fail('INTERNAL_ERROR', '不具合'), { status: 500 }),
      '削除できませんでした。もう一度お試しください',
    ],
  ])(
    '削除（%s）：前の人へのお知らせを、次の人に出さない（再レビュー L1）',
    async (_name, answer, message) => {
      serveSwitchToJiro()
      serveTaroReloadHeld()
      const gate = makeGate()
      let answered = false
      server.use(
        http.delete('/api/posts/1', async () => {
          await gate.wait
          answered = true
          return answer()
        }),
      )
      const user = await openAsTaro()

      await user.click(
        within(screen.getByRole('article')).getByRole('button', { name: 'メニュー' }),
      )
      await user.click(screen.getByRole('menuitem', { name: '削除' }))
      await user.click(screen.getByRole('button', { name: '削除する' }))
      await switchToJiro()
      gate.open()
      await waitFor(() => expect(answered).toBe(true))
      await settle()

      expect(screen.queryByText(message)).toBeNull()
      expect(screen.getByText('次郎が見る一覧')).toBeInTheDocument()
    },
  )
})

// ---- タブが替わる ----

/** 「すべて」の2回目から（読み直し・戻ったときの読み込み）を、release() まで止める */
const holdAllReload = (params: URLSearchParams, index: number) =>
  params.get('tab') === 'all' && index > 0

describe('読み直しの途中でタブを替えたとき（HIGH-2・MEDIUM-1）', () => {
  it('「すべて」に戻ると、最新を読み直す（遅れて届いた古い一覧を使わない。R-207）', async () => {
    const posts = postsDesc(2)
    const held = serveTimelineHeld(posts, holdAllReload)
    const user = await openHome()
    await screen.findByText('投稿2')

    await user.click(tab('すべて'))
    await waitFor(() => expect(held.calls).toHaveLength(2))
    await user.click(tab('フォロー中'))
    await waitFor(() => expect(held.calls).toHaveLength(3))
    await screen.findByText('投稿2')
    posts.unshift(makePost(3))
    held.release()
    await settle()

    await user.click(tab('すべて'))
    expect(await screen.findByText('投稿3')).toBeInTheDocument()
    expect(held.calls).toHaveLength(4)
  })

  it('替えたあとで「すべて」の読み直しが失敗しても、知らせない', async () => {
    const gate = makeGate()
    let allCalls = 0
    server.use(
      http.get('/api/timeline', async ({ request }) => {
        const params = new URL(request.url).searchParams
        if (params.get('tab') === 'all' && ++allCalls === 2) {
          await gate.wait
          return HttpResponse.error()
        }
        return HttpResponse.json(ok({ items: postsDesc(2), nextCursor: null }))
      }),
    )
    const user = await openHome()
    await screen.findByText('投稿2')

    await user.click(tab('すべて'))
    await waitFor(() => expect(allCalls).toBe(2))
    await user.click(tab('フォロー中'))
    await screen.findByText('投稿2')
    gate.open()
    await settle()

    expect(screen.queryByText(RELOAD_FAILED)).toBeNull()
  })

  it('読み直し中の印はタブごと：「フォロー中」にくるくるを出さず、押し直せば読み直す', async () => {
    const held = serveTimelineHeld(postsDesc(2), holdAllReload)
    const user = await openHome()
    await screen.findByText('投稿2')

    await user.click(tab('すべて'))
    expect(await screen.findByRole('status', { name: LOADING_LATEST })).toBeInTheDocument()
    await user.click(tab('フォロー中'))
    await waitFor(() => expect(held.calls).toHaveLength(3))
    await screen.findByText('投稿2')
    expect(spinner()).toBeNull()

    await user.click(tab('フォロー中'))
    await waitFor(() => expect(held.calls).toHaveLength(4))
    expect(held.calls[3]?.get('tab')).toBe('following')
    held.release()
  })
})

describe('続きを読んでいる最中に押し直して、タブを替えたとき（#12 の P7）', () => {
  it('「すべて」の読み直しが失敗しても、「フォロー中」の画面に知らせない', async () => {
    const nextPage = makeGate()
    const reloadGate = makeGate()
    let reloads = 0
    let nextPageStarted = false
    server.use(
      http.get('/api/timeline', async ({ request }) => {
        const params = new URL(request.url).searchParams
        if (params.get('tab') === 'following') {
          return HttpResponse.json(
            ok({ items: [makePost(100, { body: 'フォロー中の投稿' })], nextCursor: null }),
          )
        }
        if (params.get('cursor') !== null) {
          nextPageStarted = true
          await nextPage.wait
          return HttpResponse.json(ok({ items: postsDesc(5), nextCursor: null }))
        }
        if (++reloads === 2) {
          await reloadGate.wait
          return HttpResponse.error()
        }
        return HttpResponse.json(ok({ items: postsDesc(25).slice(0, 20), nextCursor: 6 }))
      }),
    )
    const user = await openHome()
    await screen.findByText('投稿25')

    act(() => intersectAll())
    await waitFor(() => expect(nextPageStarted).toBe(true))
    await user.click(tab('すべて'))
    await waitFor(() => expect(reloads).toBe(2))
    await user.click(tab('フォロー中'))
    await screen.findByText('フォロー中の投稿')
    reloadGate.open()
    await settle()

    expect(screen.queryByText(RELOAD_FAILED)).toBeNull()
    nextPage.open()
  })
})
