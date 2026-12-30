/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// 入力欄の薄い文字（placeholder）の色の差（非機能要件 N-26。WCAG AA は 4.5:1 以上）。
// 画面の部品のテスト（jsdom）では、::placeholder の色を読めないので、CSS の中身で確かめる。
// テストでは CSS の import が空になるので、ファイルを直接読む（styles.test.ts と同じ）
const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf-8')

/** 入力欄の背景：投稿・返信・編集の欄は白、検索の欄は灰色（SearchPage の bg-[#eff3f4]） */
const BACKGROUNDS = ['#ffffff', '#eff3f4']

function themeColor(name: string): string {
  const match = new RegExp(`--color-${name}:\\s*(#[0-9a-f]{6})`).exec(css)
  if (!match?.[1]) {
    throw new Error(`--color-${name} が index.css にありません`)
  }
  return match[1]
}

function placeholderColor(): string {
  const match = /::placeholder\s*\{\s*color:\s*var\(--color-([a-z-]+)\)/.exec(css)
  if (!match?.[1]) {
    throw new Error('::placeholder の色が index.css にありません')
  }
  return themeColor(match[1])
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((start) => {
    const value = parseInt(hex.slice(start, start + 2), 16) / 255
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (light + 0.05) / (dark + 0.05)
}

describe('入力欄の薄い文字の色（N-26）', () => {
  it.each(BACKGROUNDS)('背景 %s と 4.5:1 以上の差がある', (background) => {
    expect(contrast(placeholderColor(), background)).toBeGreaterThanOrEqual(4.5)
  })
})
