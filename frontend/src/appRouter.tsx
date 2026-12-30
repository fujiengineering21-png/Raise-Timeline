import type { QueryClient } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import type { RouteObject } from 'react-router'
import { AppProviders } from './AppProviders'
import { AppRoutes } from './AppRoutes'

/**
 * 住所の部品（Router）に渡す道の一覧。
 *
 * 「データの形」（createBrowserRouter）にしたのは、編集の画面で、離れる前に
 * 「変更を捨てますか？」と聞く useBlocker を使うため（画面設計 3.9）。
 * useBlocker は、前の形（BrowserRouter）では使えない（React Router v8 の資料）。
 *
 * 道そのものは、今までどおり AppRoutes に書く。ここでは、すべての住所を1つの道で受けて、
 * 入れ物（AppProviders）と AppRoutes を出すだけにする。
 *
 * @param extra テストで、AppRoutes の横に出したいもの（今の住所を見る部品など）
 */
export function appRouteObjects(client: QueryClient, extra?: ReactNode): RouteObject[] {
  return [
    {
      path: '*',
      element: (
        <AppProviders client={client}>
          <AppRoutes />
          {extra}
        </AppProviders>
      ),
    },
  ]
}
