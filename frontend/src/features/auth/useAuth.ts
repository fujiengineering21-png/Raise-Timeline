import { useContext } from 'react'
import { AuthContext, type AuthContextValue } from './authContext'

/** ログインの状態を読む。AuthProvider の中でだけ使える */
export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext)
  if (!value) {
    throw new Error('useAuth は AuthProvider の中で使ってください')
  }
  return value
}
