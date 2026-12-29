import { render, type RenderResult } from '@testing-library/react'
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router'
import { createQueryClient } from '../api/queryClient'
import { appRouteObjects } from '../appRouter'

/** 今の住所を画面に出す（テストで、どこへ移ったかを確かめる） */
function LocationProbe() {
  const location = useLocation()
  return <output data-testid="location">{location.pathname + location.search}</output>
}

/** 住所 path を開いた状態で、アプリ全体を表示する（本物と同じ「データの形」の道筋） */
export function renderApp(path = '/'): RenderResult {
  const client = createQueryClient({ retry: false })
  const router = createMemoryRouter(appRouteObjects(client, <LocationProbe />), {
    initialEntries: [path],
  })
  return render(<RouterProvider router={router} />)
}
