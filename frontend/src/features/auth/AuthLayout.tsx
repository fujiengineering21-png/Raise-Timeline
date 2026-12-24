import type { ReactNode } from 'react'

interface AuthLayoutProps {
  /** アプリの名前の下のひとこと（新規登録だけ） */
  tagline?: string
  children: ReactNode
}

/** 新規登録・ログインの画面の枠（真ん中に 440px で置く） */
export function AuthLayout({ tagline, children }: AuthLayoutProps) {
  return (
    <main className="mx-auto max-w-[440px] px-6 pt-10 pb-20">
      <div className="text-center">
        <div
          className="mx-auto inline-flex size-12 items-center justify-center rounded-full bg-ink text-2xl font-extrabold text-white"
          aria-hidden="true"
        >
          R
        </div>
        <h1 className="mt-3 mb-1 text-[28px] font-bold">Raise Timeline</h1>
        {tagline && <p className="m-0 text-muted">{tagline}</p>}
      </div>
      {children}
    </main>
  )
}

/** 黒くて横いっぱいのボタン（「登録する」「ログイン」） */
export const SUBMIT_BUTTON_CLASS =
  'mt-6 inline-flex min-h-11 w-full cursor-pointer items-center justify-center rounded-full border-none bg-ink px-4 font-bold text-white hover:bg-[#272c30] disabled:cursor-default disabled:opacity-50'
