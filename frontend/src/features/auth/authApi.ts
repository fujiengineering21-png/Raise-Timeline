import { postNoContent, request } from '../../api/client'
import { authResponseSchema, userSchema, type AuthResponse, type User } from '../../api/schemas'

export interface SignupInput {
  email: string
  password: string
  handle: string
  displayName: string
}

export interface LoginInput {
  email: string
  password: string
}

/** 新規登録（POST /api/auth/signup）。できたら、そのままログインした状態になる */
export function signup(input: SignupInput): Promise<AuthResponse> {
  return request('/api/auth/signup', authResponseSchema, { method: 'POST', body: input })
}

/** ログイン（POST /api/auth/login） */
export function login(input: LoginInput): Promise<AuthResponse> {
  return request('/api/auth/login', authResponseSchema, { method: 'POST', body: input })
}

/** ログアウト（POST /api/auth/logout）。リフレッシュトークンを止めて、Cookie を消す */
export function logout(): Promise<void> {
  return postNoContent('/api/auth/logout')
}

/** アクセストークンの本人（GET /api/auth/me）。期限切れなら、裏で出し直してやり直す */
export function fetchMe(): Promise<User> {
  return request('/api/auth/me', userSchema, { auth: true })
}
