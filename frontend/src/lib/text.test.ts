import { describe, expect, it } from 'vitest'
import { codePointLength, hasControlChars, hasVisibleChar, trimSpaces, utf8Bytes } from './text'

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

// SPACE_CHARS がサーバーと同じ文字かは、サーバーの TextRulesTest がこのフォルダの text.ts を読んで確かめる
describe('前後の空白の取り方（サーバーの TextRules と同じ）', () => {
  it('取る文字は、JavaScript の \\s に NEL（U+0085）を足したもの', () => {
    for (let code = 0; code <= 0xffff; code += 1) {
      const char = String.fromCharCode(code)
      const expected = code === 0x85 || /^\s$/u.test(char)
      expect(trimSpaces(`${char}a${char}`), `U+${code.toString(16)}`).toBe(
        expected ? 'a' : `${char}a${char}`,
      )
    }
  })

  it('NBSP・全角の空白・BOM は前後から取り、途中は残す', () => {
    expect(trimSpaces('\u00a0\u3000taro@example.com\ufeff\u0085')).toBe('taro@example.com')
    expect(trimSpaces('\u00a0太\u00a0郎\u3000')).toBe('太\u00a0郎')
    expect(trimSpaces('\u00a0\u3000 ')).toBe('')
  })

  it('ゼロ幅の空白と制御文字は取らない（あとのチェックで断る）', () => {
    expect(trimSpaces('\u200btaro')).toBe('\u200btaro')
    expect(trimSpaces('taro\u001c')).toBe('taro\u001c')
  })
})
