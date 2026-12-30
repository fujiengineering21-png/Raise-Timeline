import type { ReactNode } from 'react'
import { Navigate, Route, Routes, useParams, useSearchParams } from 'react-router'
import { AppLayout } from './components/AppLayout'
import { LoginPage } from './features/auth/LoginPage'
import { GuestOnly, RequireAuth } from './features/auth/RouteGuards'
import { SignupPage } from './features/auth/SignupPage'
import { HomePage } from './features/home/HomePage'
import { PostDetailPage } from './features/postDetail/PostDetailPage'
import { FollowListPage } from './features/profile/FollowListPage'
import type { FollowKind } from './features/profile/profileApi'
import { ProfileEditPage } from './features/profile/ProfileEditPage'
import { ProfilePage } from './features/profile/ProfilePage'
import { SearchPage } from './features/search/SearchPage'
import { SEARCH_PATH } from './features/search/searchPath'

/** ログインした人だけが開ける、左のメニューつきの画面 */
function Protected({ children }: { children: ReactNode }) {
  return (
    <RequireAuth>
      <AppLayout>{children}</AppLayout>
    </RequireAuth>
  )
}

/** 住所の ID ごとに、画面を作り直す（別の人のプロフィールへ移ったとき、前の人の表示を残さない） */
function ProfileRoute() {
  const handle = useParams().handle ?? ''
  return <ProfilePage key={handle} handle={handle} />
}

function FollowListRoute({ kind }: { kind: FollowKind }) {
  const handle = useParams().handle ?? ''
  return <FollowListPage key={handle} handle={handle} kind={kind} />
}

/**
 * 住所の言葉（?q=）ごとに、検索の画面を作り直す。
 * 戻るボタンで前の言葉に戻ったとき、入力欄と結果を、その言葉のものにする（R-808）
 */
function SearchRoute() {
  const [params] = useSearchParams()
  const q = params.get('q') ?? ''
  return <SearchPage key={q} q={q} />
}

/** 住所と画面の対応（画面設計 2章） */
export function AppRoutes() {
  return (
    <Routes>
      <Route
        path="/signup"
        element={
          <GuestOnly>
            <SignupPage />
          </GuestOnly>
        }
      />
      <Route
        path="/login"
        element={
          <GuestOnly>
            <LoginPage />
          </GuestOnly>
        }
      />
      <Route
        path="/"
        element={
          <Protected>
            <HomePage />
          </Protected>
        }
      />
      <Route
        path="/posts/:id"
        element={
          <Protected>
            <PostDetailPage />
          </Protected>
        }
      />
      <Route
        path="/users/:handle"
        element={
          <Protected>
            <ProfileRoute />
          </Protected>
        }
      />
      <Route
        path="/users/:handle/following"
        element={
          <Protected>
            <FollowListRoute kind="following" />
          </Protected>
        }
      />
      <Route
        path="/users/:handle/followers"
        element={
          <Protected>
            <FollowListRoute kind="followers" />
          </Protected>
        }
      />
      <Route
        path={SEARCH_PATH}
        element={
          <Protected>
            <SearchRoute />
          </Protected>
        }
      />
      <Route
        path="/settings/profile"
        element={
          <Protected>
            <ProfileEditPage />
          </Protected>
        }
      />
      {/* 見つからない画面（S-11）は、あとの回で作る。今はトップへ移す */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
