import type { AuthResponse, User } from '../api/schemas'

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
