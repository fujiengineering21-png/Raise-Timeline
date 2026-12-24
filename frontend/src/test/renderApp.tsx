import { render, type RenderResult } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router'
import { createQueryClient } from '../api/queryClient'
import { AppProviders } from '../AppProviders'
import { AppRoutes } from '../AppRoutes'

/** 今の住所を画面に出す（テストで、どこへ移ったかを確かめる） */
function LocationProbe() {
  const location = useLocation()
  return <output data-testid="location">{location.pathname + location.search}</output>
}

/** 住所 path を開いた状態で、アプリ全体を表示する */
export function renderApp(path = '/'): RenderResult {
  const client = createQueryClient({ retry: false })
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppProviders client={client}>
        <AppRoutes />
        <LocationProbe />
      </AppProviders>
    </MemoryRouter>,
  )
}
