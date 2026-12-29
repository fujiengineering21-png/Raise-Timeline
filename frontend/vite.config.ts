import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // 画面は 5173 番だけで動かす。使われていたら別の番号に逃げずに止まる（CLAUDE.md の6章）
    port: 5173,
    strictPort: true,
    // /api で始まる依頼を APIサーバー（8080）へ中継する。画面と API が同じ住所に見えるので、
    // CORS がいらず、リフレッシュトークンの Cookie（SameSite=Strict）もそのまま届く
    // localhost と書くと IPv6 の ::1 に向かって失敗することがあるので、127.0.0.1 と書く（TaskBoard と同じ）
    proxy: {
      '/api': 'http://127.0.0.1:8080',
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    // 同時に動かすテストの数。決めないと CPU の数（8）だけ動かし、それぞれが画面の作り物（jsdom）で
    // メモリを使う。Mac が重いと、テストが5秒で終わらず時間切れになった（2026-12-29）。
    // 待ち時間は延ばさず、同時に動かす数を減らす
    maxWorkers: 2,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/main.tsx', 'src/test/**', 'src/**/*.test.{ts,tsx}'],
      thresholds: { lines: 80, functions: 80, branches: 80, statements: 80 },
    },
  },
})
