import type { ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { canGoBackInApp } from './backNavigation'
import { ICON_BUTTON } from './buttonStyles'
import { Icon } from './icons'

interface BackHeaderProps {
  /** 画面の名前（太字） */
  title: string
  /** 名前の下の小さな文（「12件の投稿」「@taro」） */
  sub?: string
  /** 「←」を押したときの動き。渡さなければ、前の画面へ戻る（前がなければタイムラインへ） */
  onBack?: () => void
  /** 右に置く部品（「保存」など） */
  action?: ReactNode
  /** 帯の下に並べる部品（タブなど） */
  children?: ReactNode
}

const BACK_CLASS = `${ICON_BUTTON} text-ink`

/**
 * 上の帯：「←」と画面の名前（モックの parts.js の backHeader）。
 * 「←」は、アプリの中から来たら前の画面へ戻る。住所を直接開いた（前の画面がない）ときは、タイムラインへ
 */
export function BackHeader({ title, sub, onBack, action, children }: BackHeaderProps) {
  const navigate = useNavigate()
  const location = useLocation()
  const goBack = () => void (canGoBackInApp(location) ? navigate(-1) : navigate('/'))
  return (
    <header className="sticky top-0 z-10 border-b border-line bg-white/90 backdrop-blur-md">
      <div className="flex items-center gap-6 px-4 py-1.5">
        <button type="button" aria-label="戻る" className={BACK_CLASS} onClick={onBack ?? goBack}>
          <Icon name="back" />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="m-0 truncate text-xl font-extrabold">{title}</h1>
          {sub && <p className="m-0 truncate text-[13px] text-muted">{sub}</p>}
        </div>
        {action}
      </div>
      {children}
    </header>
  )
}
