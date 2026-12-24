import { createContext } from 'react'
import type { AuthResponse, User } from '../../api/schemas'

/** 未ログインになったわけ。ログイン画面へ移すときの住所を変える */
export type SignedOutReason = 'logout' | 'expired'

/** ログインの状態。確かめ中・ログイン中・未ログインの3つ */
export type AuthState =
  | { status: 'loading' }
  | { status: 'authenticated'; user: User }
  | { status: 'anonymous'; reason?: SignedOutReason }

export interface AuthContextValue {
  state: AuthState
  /** 登録・ログインの返事を受け取って、ログイン中にする */
  signIn: (response: AuthResponse) => void
  /** ログアウトして、ログイン画面へ移る。サーバーに届かなければ false（ログインのまま） */
  signOut: () => Promise<boolean>
}

export const AuthContext = createContext<AuthContextValue | null>(null)
