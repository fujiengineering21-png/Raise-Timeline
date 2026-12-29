import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import type { Post } from '../features/posts/postApi'
import type { FollowKind, FollowRow, Profile } from '../features/profile/profileApi'
import { fail, jiro, ok, taro } from './fixtures'
import { makeGate } from './gate'
import { refreshSucceeds } from './handlers'
import { renderApp } from './renderApp'
import { server } from './server'

const USER_NOT_FOUND = 'このユーザーは見つかりません'

/** 次郎のプロフィール（太郎が見る。まだフォローしていない） */
export function makeProfile(overrides: Partial<Profile> = {}): Profile {
  return {
    user: {
      id: jiro.id,
      handle: jiro.handle,
      displayName: jiro.displayName,
      bio: 'よろしく',
      iconUrl: null,
      createdAt: '2026-12-24T00:00:00Z',
    },
    isMe: false,
    isFollowing: false,
    followingCount: 3,
    followerCount: 5,
    postCount: 2,
    ...overrides,
  }
}

/** 太郎（ログインしている人）のプロフィール */
export function myProfile(overrides: Partial<Profile> = {}): Profile {
  return makeProfile({
    user: {
      id: taro.id,
      handle: taro.handle,
      displayName: taro.displayName,
      bio: taro.bio,
      iconUrl: null,
      createdAt: taro.createdAt,
    },
    isMe: true,
    ...overrides,
  })
}

/** 一覧の1行（user の id・handle は、id から作る） */
export function makeRow(id: number, overrides: Partial<FollowRow> = {}): FollowRow {
  return {
    user: {
      id,
      handle: `user${id}`,
      displayName: `利用者${id}`,
      bio: `自己紹介${id}\n2行目`,
      iconUrl: null,
    },
    isMe: false,
    isFollowing: false,
    ...overrides,
  }
}

/**
 * GET /api/users/{handle} の作り物。profiles にない ID は 404。
 * 中身を返すたびに profiles を読むので、テストの途中で書き換えると次の読み込みに出る
 */
export function serveProfiles(profiles: Record<string, Profile>): { calls: string[] } {
  const calls: string[] = []
  server.use(
    http.get('/api/users/:handle', ({ params }) => {
      const handle = String(params.handle)
      calls.push(handle)
      const profile = profiles[handle]
      if (!profile) {
        return HttpResponse.json(fail('NOT_FOUND', USER_NOT_FOUND), { status: 404 })
      }
      return HttpResponse.json(ok(profile))
    }),
  )
  return { calls }
}

/** id の大きい順に並んだ items から、cursor より小さい ID を pageSize 件 */
function pageOf<T>(items: T[], idOf: (item: T) => number, cursor: string | null, pageSize: number) {
  const rest = cursor === null ? items : items.filter((item) => idOf(item) < Number(cursor))
  const page = rest.slice(0, pageSize)
  const last = page[page.length - 1]
  return { items: page, nextCursor: rest.length > pageSize && last ? idOf(last) : null }
}

/** GET /api/users/{handle}/posts の作り物。posts は新しい順 */
export function serveUserPosts(posts: Post[], pageSize = 20): URLSearchParams[] {
  const calls: URLSearchParams[] = []
  server.use(
    http.get('/api/users/:handle/posts', ({ request }) => {
      const params = new URL(request.url).searchParams
      calls.push(params)
      return HttpResponse.json(ok(pageOf(posts, (post) => post.id, params.get('cursor'), pageSize)))
    }),
  )
  return calls
}

/**
 * GET /api/users/{handle}/following・followers の作り物。rows は新しくフォローした順。
 * 続きの番号は、行の user.id を使う（本物は follows の ID）
 */
export function serveFollowList(
  kind: FollowKind,
  rows: FollowRow[] | 'error',
  pageSize = 20,
): URLSearchParams[] {
  const calls: URLSearchParams[] = []
  server.use(
    http.get(`/api/users/:handle/${kind}`, ({ request }) => {
      const params = new URL(request.url).searchParams
      calls.push(params)
      if (rows === 'error') {
        return HttpResponse.json(fail('INTERNAL_ERROR', '不具合'), { status: 500 })
      }
      return HttpResponse.json(
        ok(pageOf(rows, (row) => row.user.id, params.get('cursor'), pageSize)),
      )
    }),
  )
  return calls
}

/**
 * フォローのサーバーの作り物。フォローしているかを覚えて、プロフィールを読むとその値を返す。
 * holdFirst なら、最初のフォローの返事を gate まで止める（サーバーでは先に済ませる）
 */
export function serveFollowServer(profile: Profile, holdFirst = false) {
  const gate = makeGate()
  const state = { following: profile.isFollowing, followers: profile.followerCount }
  const calls: { method: string; token: string | null }[] = []
  const handle = async ({ request }: { request: Request }) => {
    const index = calls.push({
      method: request.method,
      token: request.headers.get('Authorization'),
    })
    const following = request.method === 'POST'
    if (following !== state.following) {
      state.followers += following ? 1 : -1
    }
    state.following = following
    const answer = { following, followerCount: state.followers }
    if (holdFirst && index === 1) {
      await gate.wait
    }
    return HttpResponse.json(ok(answer))
  }
  const path = `/api/users/${profile.user.handle}/follow`
  server.use(http.post(path, handle), http.delete(path, handle))
  const current = (): Profile => ({
    ...profile,
    isFollowing: state.following,
    followerCount: state.followers,
  })
  server.use(http.get(`/api/users/${profile.user.handle}`, () => HttpResponse.json(ok(current()))))
  return { gate, calls, methods: () => calls.map((call) => call.method), current }
}

/**
 * ログインした状態で path を開き、見出し heading が出るまで待つ。
 * プロフィールの画面は、出し直し → プロフィールの読み込みと、返事を2回続けて待つので、長めに待つ
 */
export async function openPage(path: string, heading: string | RegExp) {
  server.use(refreshSucceeds)
  const user = userEvent.setup()
  renderApp(path)
  await screen.findByRole('heading', { name: heading, level: 1 }, { timeout: 5000 })
  return user
}
