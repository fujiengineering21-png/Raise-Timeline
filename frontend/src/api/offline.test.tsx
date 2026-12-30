import { onlineManager } from '@tanstack/react-query'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, describe, expect, it } from 'vitest'
import { LIKE_FAILED } from '../features/posts/LikeButton'
import { FOLLOW_FAILED } from '../features/profile/FollowButton'
import { LOAD_FAILED, SAVE_FAILED } from '../features/profile/ProfileEditPage'
import { CONNECTION_FAILED } from '../lib/messages'
import { makePost } from '../test/fixtures'
import { refreshSucceeds } from '../test/handlers'
import { makeProfile, myProfile, openPage, serveProfiles, serveUserPosts } from '../test/profile'
import { renderApp } from '../test/renderApp'
import { server } from '../test/server'
import { serveTimeline } from '../test/timeline'

// 通信が切れている（ブラウザがオフライン）ときも、待ち続けずに、すぐ失敗を知らせる。
// 決まりは createQueryClient の1か所（networkMode: 'always'）。#12 の Q26・Q31

/** 知らせが出るまで待つ時間。待ち続ける（止まる）なら、この時間で落ちる */
const SOON = { timeout: 2000 }

/** ブラウザがオフラインになったことにする（TanStack Query だけが見る印） */
function goOffline() {
  onlineManager.setOnline(false)
}

afterEach(() => onlineManager.setOnline(true))

describe('オフライン：送るとき（Q31）', () => {
  it('プロフィールの保存（S-08）は、すぐ「保存できませんでした」。入力欄は戻る', async () => {
    serveProfiles({ taro: myProfile() })
    serveUserPosts([])
    const user = await openPage('/settings/profile', 'プロフィールを編集')
    const bio = () => screen.getByRole('textbox', { name: '自己紹介' })
    await waitFor(() => expect(bio()).toBeEnabled(), { timeout: 5000 })
    await user.type(bio(), 'こんにちは')
    server.use(http.put('/api/users/me', () => HttpResponse.error()))
    goOffline()

    await user.click(screen.getByRole('button', { name: '保存' }))

    expect(await screen.findByText(SAVE_FAILED, {}, SOON)).toBeInTheDocument()
    expect(bio()).toBeEnabled()
    expect(bio()).toHaveValue('こんにちは')
  })

  it('ログイン（S-02）は、すぐ通信の失敗を知らせる', async () => {
    server.use(http.post('/api/auth/login', () => HttpResponse.error()))
    const user = userEvent.setup()
    renderApp('/login')
    await screen.findByRole('heading', { name: 'ログイン' })
    goOffline()

    await user.type(screen.getByLabelText('メールアドレス'), 'taro@example.com')
    await user.type(screen.getByLabelText('パスワード'), 'password1')
    await user.click(screen.getByRole('button', { name: 'ログイン' }))

    expect(await screen.findByText(CONNECTION_FAILED, {}, SOON)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'ログイン' })).toBeEnabled()
  })

  it('登録（S-01）は、すぐ通信の失敗を知らせる', async () => {
    server.use(http.post('/api/auth/signup', () => HttpResponse.error()))
    const user = userEvent.setup()
    renderApp('/signup')
    await screen.findByRole('heading', { name: 'アカウントを作る' })
    goOffline()

    await user.type(screen.getByLabelText('メールアドレス'), 'taro@example.com')
    await user.type(screen.getByLabelText(/^パスワード（/), 'password1')
    await user.type(screen.getByLabelText(/^ユーザーID/), 'taro')
    await user.type(screen.getByLabelText(/^表示名/), '太郎')
    await user.click(screen.getByRole('button', { name: '登録する' }))

    expect(await screen.findByText(CONNECTION_FAILED, {}, SOON)).toBeInTheDocument()
  })

  it('いいね・フォローも、今までどおりすぐ失敗を知らせる（ボタンごとの決まりを、1か所に移した）', async () => {
    serveProfiles({ jiro: makeProfile() })
    serveUserPosts([makePost(5)])
    server.use(
      http.post('/api/posts/5/like', () => HttpResponse.error()),
      http.post('/api/users/jiro/follow', () => HttpResponse.error()),
    )
    const user = await openPage('/users/jiro', '次郎')
    const like = await screen.findByRole('button', { name: 'いいね 0件' }, { timeout: 5000 })
    goOffline()

    await user.click(like)
    expect(await screen.findByText(LIKE_FAILED, {}, SOON)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'フォローする' }))
    expect(await screen.findByText(FOLLOW_FAILED, {}, SOON)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'フォローする' })).toBeInTheDocument()
  })
})

describe('オフライン：読むとき（Q26）', () => {
  it('編集を開くと、すぐ「プロフィールを読み込めませんでした」と「もう一度読み込む」', async () => {
    serveUserPosts([])
    server.use(http.get('/api/users/taro', () => HttpResponse.error()))
    goOffline()

    await openPage('/settings/profile', 'プロフィールを編集')

    expect(await screen.findByText(LOAD_FAILED, {}, SOON)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'もう一度読み込む' })).toBeInTheDocument()
  })

  it('タイムラインは、すぐ「投稿を読み込めませんでした」。つながっても、自動では読み直さない', async () => {
    let calls = 0
    server.use(
      http.get('/api/timeline', () => {
        calls += 1
        return HttpResponse.error()
      }),
    )
    goOffline()
    server.use(refreshSucceeds)
    renderApp('/')

    expect(
      await screen.findByText('投稿を読み込めませんでした', {}, { timeout: 5000 }),
    ).toBeInTheDocument()
    expect(calls).toBe(1)

    const later = serveTimeline([makePost(1)])
    onlineManager.setOnline(true)
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(screen.getByText('投稿を読み込めませんでした')).toBeInTheDocument()
    expect(later).toHaveLength(0)
  })

  it('ユーザー検索も、すぐ「検索できませんでした」と「もう一度検索する」', async () => {
    server.use(
      refreshSucceeds,
      http.get('/api/search/users', () => HttpResponse.error()),
    )
    goOffline()
    renderApp('/search?q=taro')

    expect(
      await screen.findByText(
        '検索できませんでした。もう一度お試しください',
        {},
        { timeout: 5000 },
      ),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'もう一度検索する' })).toBeInTheDocument()
  })
})
