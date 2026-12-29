import type { QueryClient } from '@tanstack/react-query'
import { render, type RenderResult } from '@testing-library/react'
import { createBrowserRouter, createMemoryRouter, RouterProvider, useLocation } from 'react-router'
import { createQueryClient } from '../api/queryClient'
import { appRouteObjects } from '../appRouter'

/** 今の住所を画面に出す（テストで、どこへ移ったかを確かめる） */
function LocationProbe() {
  const location = useLocation()
  return <output data-testid="location">{location.pathname + location.search}</output>
}

export type AppRender = RenderResult & { client: QueryClient }

/**
 * 住所 path を開いた状態で、アプリ全体を表示する（本物と同じ「データの形」の道筋）。
 * path に配列を渡すと、前の画面から順に開いた状態（最後が今の画面）になる
 */
export function renderApp(path: string | string[] = '/'): AppRender {
  const client = createQueryClient({ retry: false })
  const router = createMemoryRouter(appRouteObjects(client, <LocationProbe />), {
    initialEntries: Array.isArray(path) ? path : [path],
  })
  return { ...render(<RouterProvider router={router} />), client }
}

/**
 * 住所 path を「直接開いた」状態で、本物と同じ住所の仕組み（ブラウザの履歴）で表示する。
 * 「戻る」が、前の画面がないときにアプリの外へ出ないかを確かめるのに使う
 */
export function renderBrowserApp(path: string): AppRender {
  // 前のテストの履歴の印（何番目の画面か）を消して、この住所を最初の画面にする
  window.history.replaceState(null, '', path)
  const client = createQueryClient({ retry: false })
  const router = createBrowserRouter(appRouteObjects(client, <LocationProbe />))
  return { ...render(<RouterProvider router={router} />), client }
}
