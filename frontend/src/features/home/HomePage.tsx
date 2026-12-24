import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { fetchMe } from '../auth/authApi'
import { useAuth } from '../auth/useAuth'
import { useDocumentTitle } from '../../lib/useDocumentTitle'

/**
 * ログイン成功の仮の画面（タイムライン S-03 は、あとの回でここに作る）。
 * 表示名は GET /api/auth/me で読む。アクセストークンが切れていたら、裏で出し直してから読む。
 */
export function HomePage() {
  useDocumentTitle('ホーム')
  const { state, signOut } = useAuth()
  const [signingOut, setSigningOut] = useState(false)
  const me = useQuery({ queryKey: ['me'], queryFn: fetchMe })
  const user = me.data ?? (state.status === 'authenticated' ? state.user : null)

  const handleSignOut = () => {
    setSigningOut(true)
    void signOut().then((done) => {
      // 失敗したときだけ、ボタンを押せる状態に戻す（成功したら、この画面は閉じる）
      if (!done) {
        setSigningOut(false)
      }
    })
  }

  return (
    <main className="mx-auto max-w-[600px] px-6 pt-16 pb-20 text-center">
      <h1 className="m-0 text-[28px] font-bold">ログイン成功</h1>
      {user && (
        <p className="mt-3 mb-0">
          <span className="font-bold">{user.displayName}</span>
          <span className="ml-1 text-muted">@{user.handle}</span>
          <span> さん、ようこそ</span>
        </p>
      )}
      <p className="mt-2 mb-0 text-sm text-muted">タイムラインは、これから作ります。</p>
      <button
        type="button"
        className="mt-8 inline-flex min-h-9 cursor-pointer items-center justify-center rounded-full border border-line-strong bg-white px-4 font-bold hover:bg-hover disabled:cursor-default disabled:opacity-50"
        onClick={handleSignOut}
        disabled={signingOut}
      >
        {signingOut ? 'ログアウトしています…' : 'ログアウト'}
      </button>
    </main>
  )
}
