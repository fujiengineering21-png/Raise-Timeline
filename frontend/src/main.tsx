import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider } from 'react-router'
import './index.css'
import { createQueryClient } from './api/queryClient'
import { appRouteObjects } from './appRouter'

const queryClient = createQueryClient()

// 住所の部品は、React の外で1回だけ作る（React Router の決まり）
const router = createBrowserRouter(appRouteObjects(queryClient))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
)
