import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterAll, afterEach, beforeAll } from 'vitest'
import { setAccessToken, setAccountSwitchedHandler, setSessionExpiredHandler } from '../api/client'
import { server } from './server'

// 用意していない URL への通信は、テストの失敗にする（気づかずに本物へ通信しないように）
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }))
afterEach(() => {
  cleanup()
  server.resetHandlers()
  // メモリに持つアクセストークンを、次のテストへ持ち越さない
  setAccessToken(null)
  setSessionExpiredHandler(null)
  setAccountSwitchedHandler(null)
  document.title = ''
})
afterAll(() => server.close())
