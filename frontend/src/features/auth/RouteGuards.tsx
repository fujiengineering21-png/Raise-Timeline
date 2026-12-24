import type { ReactNode } from 'react'
import { Navigate, useLocation, useSearchParams } from 'react-router'
import { useAuth } from './useAuth'
import { safeNext } from './validation'

interface GuardProps {
  children: ReactNode
}

/** ログインを確かめている間に出す */
function Checking() {
  return (
    <p className="mt-24 text-center text-muted" role="status">
      読み込み中…
    </p>
  )
}

/**
 * ログインした人だけが開ける画面を包む（R-107）。
 * 未ログインなら、開こうとした住所を next に入れて、ログイン画面へ移す。
 */
export function RequireAuth({ children }: GuardProps) {
  const { state } = useAuth()
  const location = useLocation()
  if (state.status === 'loading') {
    return <Checking />
  }
  if (state.status === 'anonymous') {
    if (state.reason === 'logout') {
      return <Navigate to="/login" replace />
    }
    const params = new URLSearchParams({ next: location.pathname + location.search })
    if (state.reason === 'expired') {
      params.set('expired', '1')
    }
    return <Navigate to={`/login?${params.toString()}`} replace />
  }
  return children
}

/** 新規登録・ログインの画面を包む。ログイン中なら、next（なければトップ）へ移す（R-108） */
export function GuestOnly({ children }: GuardProps) {
  const { state } = useAuth()
  const [searchParams] = useSearchParams()
  if (state.status === 'loading') {
    return <Checking />
  }
  if (state.status === 'authenticated') {
    return <Navigate to={safeNext(searchParams.get('next'))} replace />
  }
  return children
}
