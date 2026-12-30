import { describe, expect, it } from 'vitest'
import {
  BIO_CONTROL_MESSAGE,
  BIO_LENGTH_MESSAGE,
  bioLeft,
  checkBio,
  checkName,
  formatJoined,
  NAME_CONTROL_MESSAGE,
  NAME_LENGTH_MESSAGE,
  nameLeft,
  normalizeBio,
  normalizeName,
} from './profileText'

// 表示名と自己紹介の決まり（06 の5章）。サーバーの ProfileRequest と同じ

describe('表示名', () => {
  it.each([
    ['1字', 'あ', null],
    ['50字', 'あ'.repeat(50), null],
    ['絵文字は1字', '😀'.repeat(50), null],
    ['前後の空白は数えない', ` ${'あ'.repeat(50)}\u3000`, null],
    ['空', '', NAME_LENGTH_MESSAGE],
    ['空白だけ（全角の空白も）', ' \u3000', NAME_LENGTH_MESSAGE],
    ['51字', 'あ'.repeat(51), NAME_LENGTH_MESSAGE],
    ['見えない字だけ', '\u200b', NAME_LENGTH_MESSAGE],
    ['制御文字', 'あ\u0000い', NAME_CONTROL_MESSAGE],
    ['途中の改行', 'あ\nい', NAME_CONTROL_MESSAGE],
  ])('%s', (_name, value, expected) => {
    expect(checkName(value)).toBe(expected)
  })

  it('前後の空白を取って数え、送る', () => {
    expect(normalizeName('  太郎\u3000')).toBe('太郎')
    expect(nameLeft('  太郎\u3000')).toBe(48)
  })
})

describe('自己紹介', () => {
  it.each([
    ['空', '', null],
    ['160字', 'あ'.repeat(160), null],
    ['改行とタブ', 'あ\n\tい', null],
    ['161字', 'あ'.repeat(161), BIO_LENGTH_MESSAGE],
    ['制御文字', 'あ\u0007い', BIO_CONTROL_MESSAGE],
  ])('%s', (_name, value, expected) => {
    expect(checkBio(value)).toBe(expected)
  })

  it('投稿と同じに整える（改行をそろえ、前後を取り、改行は続けて3つまで）', () => {
    expect(normalizeBio(' あ\r\n\n\n\n\nい \n')).toBe('あ\n\n\nい')
    expect(bioLeft('あ\n\n\n\n\nい')).toBe(160 - 5)
  })
})

describe('利用開始の年月', () => {
  it('日本時間の年と月で出す', () => {
    expect(formatJoined('2026-12-24T00:00:00Z')).toBe('2026年12月から利用')
    // 日本時間では、もう次の月
    expect(formatJoined('2026-11-30T16:00:00Z')).toBe('2026年12月から利用')
  })
})
