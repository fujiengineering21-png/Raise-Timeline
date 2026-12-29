import type { AuthResponse, User } from '../api/schemas'
import type { Comment } from '../features/postDetail/commentApi'
import type { Post, TimelinePage } from '../features/posts/postApi'

export const taro: User = {
  id: 1,
  handle: 'taro',
  displayName: '太郎',
  bio: '',
  createdAt: '2026-12-24T00:00:00Z',
}

/** ほかのタブでログインした、別の人 */
export const jiro: User = {
  id: 2,
  handle: 'jiro',
  displayName: '次郎',
  bio: '',
  createdAt: '2026-12-24T00:00:00Z',
}

export function authResponse(accessToken = 'access-1', user: User = taro): AuthResponse {
  return { user, accessToken, expiresAt: '2026-12-24T00:15:00Z' }
}

/** 成功の包み */
export function ok<T>(data: T) {
  return { success: true, data, error: null, meta: null }
}

/** 失敗の包み */
export function fail(code: string, message: string, fields: Record<string, string> = {}) {
  return { success: false, data: null, error: { code, message, fields }, meta: null }
}

/** 投稿が1件もないタイムライン */
export const emptyPage: TimelinePage = { items: [], nextCursor: null }

/** 見本の投稿。id が大きいほど新しい */
export function makePost(id: number, overrides: Partial<Post> = {}): Post {
  return {
    id,
    author: { id: jiro.id, handle: jiro.handle, displayName: jiro.displayName, iconUrl: null },
    body: `投稿${id}`,
    imageUrl: null,
    likeCount: 0,
    commentCount: 0,
    likedByMe: false,
    mine: false,
    createdAt: '2026-12-24T00:00:00Z',
    editedAt: null,
    ...overrides,
  }
}

/** 太郎（ログインしている人）の投稿 */
export function myPost(id: number, overrides: Partial<Post> = {}): Post {
  return makePost(id, {
    author: { id: taro.id, handle: taro.handle, displayName: taro.displayName, iconUrl: null },
    mine: true,
    ...overrides,
  })
}

/** 見本のコメント。id が大きいほど新しい。書いた人は次郎 */
export function makeComment(id: number, overrides: Partial<Comment> = {}): Comment {
  return {
    id,
    author: { id: jiro.id, handle: jiro.handle, displayName: jiro.displayName, iconUrl: null },
    body: `コメント${id}`,
    createdAt: '2026-12-24T00:00:00Z',
    mine: false,
    ...overrides,
  }
}

/** 太郎（ログインしている人）のコメント */
export function myComment(id: number, overrides: Partial<Comment> = {}): Comment {
  return makeComment(id, {
    author: { id: taro.id, handle: taro.handle, displayName: taro.displayName, iconUrl: null },
    mine: true,
    ...overrides,
  })
}
