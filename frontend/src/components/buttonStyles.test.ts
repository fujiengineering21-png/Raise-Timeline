import { describe, expect, it } from 'vitest'
import {
  BUTTON_DANGER,
  BUTTON_DARK,
  BUTTON_OUTLINE,
  BUTTON_PRIMARY,
  BUTTON_UNFOLLOW,
} from './buttonStyles'

/** 枠の色を決める部品（border-transparent・border-line-strong・border-[#…]）を拾う */
function borderColors(style: string): string[] {
  return style
    .split(/\s+/)
    .filter((name) => /^border-(?!none$)(?:\[#|transparent$|[a-z]+-?[a-z]*$)/.test(name))
}

describe('ボタンの見た目', () => {
  // 同じ種類の決まりが2つあると、CSS の並び順で片方が負ける。
  // 枠のボタンの枠が透明になり、白い背景に溶けていた（2026-12-29 の画面の確認）
  it.each([
    ['BUTTON_PRIMARY', BUTTON_PRIMARY],
    ['BUTTON_DARK', BUTTON_DARK],
    ['BUTTON_OUTLINE', BUTTON_OUTLINE],
    ['BUTTON_UNFOLLOW', BUTTON_UNFOLLOW],
    ['BUTTON_DANGER', BUTTON_DANGER],
  ])('%s は枠の色を1つだけ持つ', (_name, style) => {
    expect(borderColors(style)).toHaveLength(1)
  })

  it('枠のボタンは、見える色の枠を持つ', () => {
    expect(borderColors(BUTTON_OUTLINE)).toEqual(['border-line-strong'])
    expect(borderColors(BUTTON_UNFOLLOW)).toEqual(['border-[#fdc9ce]'])
  })
})
