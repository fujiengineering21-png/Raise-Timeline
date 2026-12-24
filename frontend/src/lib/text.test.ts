import { describe, expect, it } from 'vitest'
import { codePointLength, hasControlChars, hasVisibleChar, utf8Bytes } from './text'

describe('文字の数え方', () => {
  it('絵文字も1字、日本語は3バイト', () => {
    expect(codePointLength('😀あa')).toBe(3)
    expect(utf8Bytes('あa')).toBe(4)
  })

  it('制御文字（NUL・タブ・DEL・C1）を見つける', () => {
    expect(hasControlChars('a\u0000')).toBe(true)
    expect(hasControlChars('a\tb')).toBe(true)
    expect(hasControlChars('\u007f')).toBe(true)
    expect(hasControlChars('\u009f')).toBe(true)
    expect(hasControlChars('太郎 😀')).toBe(false)
  })

  it('空白・ゼロ幅・埋め字だけなら、見える字がない', () => {
    expect(hasVisibleChar('\u00a0\u200b\u3164\u2800\ufeff')).toBe(false)
    expect(hasVisibleChar(' 太 ')).toBe(true)
  })
})
