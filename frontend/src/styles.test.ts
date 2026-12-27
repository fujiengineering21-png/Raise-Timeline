/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// テストでは CSS の import が空になるので、ファイルを直接読む（テストは frontend/ で動く）
const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf-8')

// 2026-12-27 の点検（J）：スマホで下に引っぱると、アプリの読み直しと一緒に、
// ブラウザの標準の「引っぱって再読み込み」も動き、ページごと読み直されて下書きが消えるおそれがあった
describe('画面全体の見た目（index.css）', () => {
  it('ブラウザの標準の「引っぱって再読み込み」を止める（アプリの読み直しだけを使う。R-207）', () => {
    expect(css).toMatch(/html,\s*body\s*\{[^}]*overscroll-behavior-y:\s*contain/)
  })
})
