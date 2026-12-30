import { QueryClientProvider, type QueryClient } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { ToastProvider } from './components/ToastProvider'
import { AuthProvider } from './features/auth/AuthProvider'

interface AppProvidersProps {
  client: QueryClient
  children: ReactNode
}

/** 画面全体で使う入れ物（データ・お知らせ・ログインの状態）。住所の部品（Router）の中に置く（appRouter.tsx） */
export function AppProviders({ client, children }: AppProvidersProps) {
  return (
    <QueryClientProvider client={client}>
      <ToastProvider>
        <AuthProvider>{children}</AuthProvider>
      </ToastProvider>
    </QueryClientProvider>
  )
}
