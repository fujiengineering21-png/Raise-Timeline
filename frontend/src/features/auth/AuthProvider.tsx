import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  getCurrentUserId,
  isConnectionOrServerFailure,
  refreshSession,
  setAccessToken,
  setAccountSwitchedHandler,
  setSessionExpiredHandler,
  waitForRefresh,
} from '../../api/client'
import type { AuthResponse, User } from '../../api/schemas'
import { useToast } from '../../components/useToast'
import { onImageRefresh } from '../../lib/imageRefresh'
import { ACCOUNT_SWITCHED, CONNECTION_FAILED, LOGOUT_FAILED } from '../../lib/messages'
import { AuthContext, type AuthContextValue, type AuthState } from './authContext'
import { fetchMe, logout } from './authApi'

interface AuthProviderProps {
  children: ReactNode
}

/**
 * ログインの状態を持つ。
 * - 開いたとき（読み直したとき）は、まずリフレッシュトークンの Cookie で出し直しを試す。
 *   Cookie が生きていれば、ログイン画面を出さずにそのまま入れる
 * - 使っている途中で出し直しもできなくなったら、未ログイン（期限切れ）にする
 * - 出し直したら別の人に替わっていた（ほかのタブで別の人がログインした）ら、その人に切り替える
 */
export function AuthProvider({ children }: AuthProviderProps) {
  const [state, setState] = useState<AuthState>({ status: 'loading' })
  const queryClient = useQueryClient()
  const showToast = useToast()

  useEffect(() => {
    let active = true
    refreshSession().then(
      (response) => {
        if (active) {
          setState({ status: 'authenticated', user: response.user })
        }
      },
      (error: unknown) => {
        if (!active) {
          return
        }
        setState({ status: 'anonymous' })
        // Cookie がない・切れている（401）は、ふつうの未ログイン。
        // つながらない・サーバーの不具合（500 など）のときは、黙ってログイン画面にせずに知らせる
        if (isConnectionOrServerFailure(error)) {
          showToast(CONNECTION_FAILED)
        }
      },
    )
    return () => {
      active = false
    }
  }, [showToast])

  useEffect(() => {
    setSessionExpiredHandler(() => {
      queryClient.clear()
      setState({ status: 'anonymous', reason: 'expired' })
    })
    return () => setSessionExpiredHandler(null)
  }, [queryClient])

  useEffect(() => {
    setAccountSwitchedHandler((user) => {
      // 前の人のデータ（自分の情報など）を残さない
      queryClient.clear()
      setState({ status: 'authenticated', user })
      showToast(ACCOUNT_SWITCHED)
    })
    return () => setAccountSwitchedHandler(null)
  }, [queryClient, showToast])

  const signIn = useCallback((response: AuthResponse) => {
    setAccessToken(response.accessToken, response.user.id)
    setState({ status: 'authenticated', user: response.user })
  }, [])

  const signOut = useCallback(async () => {
    // 裏で出し直している途中なら、先に終わらせる。終わる前にログアウトすると、
    // あとから届いた出し直しの返事で、新しい券とアクセストークンが戻ってしまう
    await waitForRefresh()
    try {
      await logout()
    } catch {
      // サーバーに届かないと、券が Cookie とサーバーに残る。この画面だけログアウトすると、
      // 共用の PC で次の人が読み直したときに、前の人として入れてしまう。ログインのまま押し直してもらう
      showToast(LOGOUT_FAILED)
      return false
    }
    setAccessToken(null)
    queryClient.clear()
    setState({ status: 'anonymous', reason: 'logout' })
    return true
  }, [queryClient, showToast])

  const updateUser = useCallback((user: User) => {
    setState((current) =>
      current.status === 'authenticated' && current.user.id === user.id
        ? { status: 'authenticated', user }
        : current,
    )
  }, [])

  // 自分のアイコンの住所も15分で切れる。画像が読めずに住所を読み直すときは、自分の情報も読み直す
  // （左のメニューと入力欄のアイコン）。読めなくても、今のアイコンのまま（人型に替わる）にする
  useEffect(
    () =>
      onImageRefresh(() => {
        if (getCurrentUserId() === null) {
          return
        }
        fetchMe().then(updateUser, () => undefined)
      }),
    [updateUser],
  )

  const value = useMemo<AuthContextValue>(
    () => ({ state, signIn, signOut, updateUser }),
    [state, signIn, signOut, updateUser],
  )
  return <AuthContext value={value}>{children}</AuthContext>
}
