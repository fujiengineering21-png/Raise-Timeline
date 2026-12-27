import { Fragment, type ReactNode } from 'react'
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
 * 中の画面は、ログインしている人が替わったら作り直す。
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
  // 人ごとに画面を作り直す。ほかのタブで別の人がログインして切り替わったとき、
  // 前の人の下書き・一覧・「…」メニューを残さない（2026-12-27 の点検 A）。
  // 残すと、前の人の下書きが、新しい人の名前で投稿されてしまう
  return <Fragment key={state.user.id}>{children}</Fragment>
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
