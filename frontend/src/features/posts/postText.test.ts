import { describe, expect, it } from 'vitest'
import {
  BODY_CONTROL_MESSAGE,
  BODY_LENGTH_MESSAGE,
  bodyLength,
  checkBody,
  normalizeBody,
} from './postText'

describe('本文の整え方（機能定義書 03 の5章）', () => {
  // サーバーの PostTextTest と同じ例。例を変えるときは、両方を同じに直す
  it.each([
    ['  こんにちは  ', 'こんにちは', '前後の空白を取る'],
    ['\n\nこんにちは\n\n', 'こんにちは', '前後の改行を取る'],
    ['\u00A0\u3000こんにちは\uFEFF', 'こんにちは', 'NBSP・全角の空白・BOM も取る'],
    ['a\r\nb\rc', 'a\nb\nc', 'CR LF と CR を LF にそろえる'],
    ['a\n\n\n\n\nb', 'a\n\n\nb', '改行は続けて3つまで'],
    ['a\n\n\nb', 'a\n\n\nb', '改行3つはそのまま'],
    ['a \n b', 'a \n b', '途中の空白はそのまま'],
    ['\u200Bこんにちは', '\u200Bこんにちは', 'ゼロ幅の空白は取らない（あとのチェックで見る）'],
  ])('%j → %j（%s）', (raw, expected) => {
    expect(normalizeBody(raw)).toBe(expected)
  })

  it('空白と改行だけなら空になる', () => {
    expect(normalizeBody(' \n\u3000\r\n ')).toBe('')
  })
})

describe('本文の字数とチェック（R-302・R-303）', () => {
  it('字数は、整えたあとのコードポイントで数える。絵文字の 😀 も1字', () => {
    expect(bodyLength('  😀あ\r\n  ')).toBe(2)
  })

  it('280字は送れて、281字は送れない', () => {
    expect(checkBody('あ'.repeat(280))).toBeNull()
    expect(checkBody('あ'.repeat(281))).toBe(BODY_LENGTH_MESSAGE)
  })

  it('空・空白だけ・見えない文字だけは、字数の文になる', () => {
    expect(checkBody('')).toBe(BODY_LENGTH_MESSAGE)
    expect(checkBody(' \n\u3000')).toBe(BODY_LENGTH_MESSAGE)
    expect(checkBody('\u200B')).toBe(BODY_LENGTH_MESSAGE)
    expect(checkBody('\u3164')).toBe(BODY_LENGTH_MESSAGE)
  })

  it('改行とタブのほかの制御文字があれば、使えない文字の文になる', () => {
    expect(checkBody('こん\u0000にちは')).toBe(BODY_CONTROL_MESSAGE)
    expect(checkBody('a\u001Bb')).toBe(BODY_CONTROL_MESSAGE)
    expect(checkBody('a\u0085b')).toBe(BODY_CONTROL_MESSAGE)
  })

  it('改行とタブ、<script> の文字は、そのまま送れる', () => {
    expect(checkBody('a\n\tb')).toBeNull()
    expect(checkBody('<script>alert(1)</script>')).toBeNull()
  })
})
