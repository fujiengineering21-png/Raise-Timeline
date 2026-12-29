import { useState, type ReactNode } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router'
import { useAuth } from '../features/auth/useAuth'
import { userPath } from '../features/profile/userPath'
import { Avatar } from './Avatar'
import { type ComposeRequestState } from './composeRequest'
import { BUTTON_PRIMARY, ICON_BUTTON } from './buttonStyles'
import { Icon, type IconName } from './icons'

const NAV_ITEM =
  'flex items-center gap-4 rounded-full p-2.5 text-[19px] text-ink no-underline sm:p-3 lg:px-3'

/** まだ作っていない画面（検索 S-10）。見た目だけ出し、押せなくする */
function UnavailableNavItem({ icon, label }: { icon: IconName; label: string }) {
  return (
    <span
      role="link"
      aria-disabled="true"
      aria-label={label}
      title={`${label}（これから作ります）`}
      className={`${NAV_ITEM} cursor-default opacity-50`}
    >
      <Icon name={icon} size={26} />
      <span className="hidden lg:inline">{label}</span>
    </span>
  )
}

interface AppLayoutProps {
  children: ReactNode
}

/**
 * ログインしたあとの画面の組み立て（画面設計 3.1。モックの app.js）。
 * - PC（1024px〜）：左に名前つきのメニュー、真ん中に 600px の中身
 * - タブレット（640〜1023px）：左にアイコンだけのメニュー
 * - スマホ（〜639px）：下にアイコンのメニュー、右下に「投稿する」の丸いボタン
 */
export function AppLayout({ children }: AppLayoutProps) {
  const { state, signOut } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [signingOut, setSigningOut] = useState(false)
  const user = state.status === 'authenticated' ? state.user : null

  // タイムラインの入力欄へ移る（R-301）。今タイムラインにいるときは、履歴を増やさない
  const requestCompose = () => {
    const composeState: ComposeRequestState = { compose: Date.now() }
    void navigate('/', { state: composeState, replace: location.pathname === '/' })
  }

  // ログアウトは確かめずに出る（R-106。モックの確認のダイアログは使わない）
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
    <div className="min-h-screen sm:flex sm:justify-center">
      <nav
        aria-label="メニュー"
        className="fixed inset-x-0 bottom-0 z-50 flex h-14 items-center justify-around border-t border-line bg-white px-2 sm:sticky sm:top-0 sm:h-screen sm:w-[88px] sm:shrink-0 sm:flex-col sm:items-center sm:justify-start sm:gap-1 sm:self-start sm:border-t-0 sm:px-3 sm:py-2 lg:w-[260px] lg:items-stretch"
      >
        <Link
          to="/"
          aria-label="Raise Timeline（ホーム）"
          className="hidden items-center gap-2.5 p-2.5 text-lg font-extrabold text-ink no-underline sm:flex lg:px-3"
        >
          <span
            aria-hidden="true"
            className="inline-flex size-[34px] items-center justify-center rounded-full bg-ink font-extrabold text-white"
          >
            R
          </span>
          <span className="hidden lg:inline">Raise Timeline</span>
        </Link>
        <NavLink
          to="/"
          end
          aria-label="ホーム"
          className={({ isActive }) =>
            `${NAV_ITEM} hover:bg-hover ${isActive ? 'font-extrabold' : ''}`
          }
        >
          <Icon name="home" size={26} />
          <span className="hidden lg:inline">ホーム</span>
        </NavLink>
        <UnavailableNavItem icon="search" label="検索" />
        {user && (
          <NavLink
            to={userPath(user.handle)}
            aria-label="プロフィール"
            className={({ isActive }) =>
              `${NAV_ITEM} hover:bg-hover ${isActive ? 'font-extrabold' : ''}`
            }
          >
            <Icon name="user" size={26} />
            <span className="hidden lg:inline">プロフィール</span>
          </NavLink>
        )}
        {/* スマホの幅では出さない（右下の丸いボタンを使う）。BUTTON_PRIMARY の inline-flex に勝つよう max-sm: で消す */}
        <button
          type="button"
          aria-label="投稿する"
          className={`${BUTTON_PRIMARY} mt-3 size-[52px] p-0 text-[17px] max-sm:hidden lg:h-auto lg:w-auto lg:p-3.5`}
          onClick={requestCompose}
        >
          <span className="lg:hidden">
            <Icon name="pen" />
          </span>
          <span className="hidden lg:inline">投稿する</span>
        </button>
        <div className="flex items-center gap-2 sm:mt-auto sm:flex-col sm:p-1 lg:flex-row lg:p-2.5">
          {user && (
            <div className="hidden min-w-0 flex-1 items-center gap-2.5 sm:flex">
              <Avatar />
              <span className="hidden min-w-0 flex-col leading-tight lg:flex">
                <span className="truncate font-bold">{user.displayName}</span>
                <span className="truncate text-muted">@{user.handle}</span>
              </span>
            </div>
          )}
          <button
            type="button"
            aria-label="ログアウト"
            title={signingOut ? 'ログアウトしています…' : 'ログアウト'}
            className={ICON_BUTTON}
            onClick={handleSignOut}
            disabled={signingOut}
          >
            <Icon name="logout" />
          </button>
        </div>
      </nav>
      <main className="min-h-screen w-full pb-[72px] sm:max-w-[600px] sm:border-x sm:border-line sm:pb-0">
        {children}
      </main>
      <button
        type="button"
        aria-label="投稿する"
        className="fixed right-4 bottom-[72px] z-[60] flex size-14 cursor-pointer items-center justify-center rounded-full border-none bg-primary text-[28px] text-white shadow-lg sm:hidden"
        onClick={requestCompose}
      >
        ＋
      </button>
    </div>
  )
}
