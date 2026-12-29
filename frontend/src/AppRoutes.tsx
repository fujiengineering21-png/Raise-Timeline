import { Navigate, Route, Routes } from 'react-router'
import { AppLayout } from './components/AppLayout'
import { LoginPage } from './features/auth/LoginPage'
import { GuestOnly, RequireAuth } from './features/auth/RouteGuards'
import { SignupPage } from './features/auth/SignupPage'
import { HomePage } from './features/home/HomePage'
import { PostDetailPage } from './features/postDetail/PostDetailPage'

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
          <RequireAuth>
            <AppLayout>
              <HomePage />
            </AppLayout>
          </RequireAuth>
        }
      />
      <Route
        path="/posts/:id"
        element={
          <RequireAuth>
            <AppLayout>
              <PostDetailPage />
            </AppLayout>
          </RequireAuth>
        }
      />
      {/* 見つからない画面（S-11）は、あとの回で作る。今はトップへ移す */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
