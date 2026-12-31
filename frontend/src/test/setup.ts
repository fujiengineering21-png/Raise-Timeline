import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, beforeEach, vi } from 'vitest'
import { setAccessToken, setAccountSwitchedHandler, setSessionExpiredHandler } from '../api/client'
import { resetImageRefresh } from '../lib/imageRefresh'
import { resetIntersectionObservers, StubIntersectionObserver } from './intersection'
import { scrollToMock } from './scroll'
import { server } from './server'

// 用意していない URL への通信は、テストの失敗にする（気づかずに本物へ通信しないように）
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }))
beforeEach(() => {
  // jsdom には、見える所に来たかを知らせる仕組みとスクロールがないので、作り物にする
  vi.stubGlobal('IntersectionObserver', StubIntersectionObserver)
  scrollToMock.mockClear()
  window.scrollTo = scrollToMock
})
afterEach(() => {
  cleanup()
  server.resetHandlers()
  // メモリに持つアクセストークンを、次のテストへ持ち越さない
  setAccessToken(null)
  setSessionExpiredHandler(null)
  setAccountSwitchedHandler(null)
  document.title = ''
  document.body.style.overflow = ''
  localStorage.clear()
  resetIntersectionObservers()
  // 画像の住所の読み直し（1分に1回まで）の時刻を、次のテストへ持ち越さない
  resetImageRefresh()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  // ブラウザの履歴の印（renderBrowserApp が使う）を、次のテストへ持ち越さない
  window.history.replaceState(null, '', '/')
})
afterAll(() => server.close())
