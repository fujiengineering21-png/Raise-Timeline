import { describe, expect, it } from 'vitest'
import {
  checkDisplayName,
  checkEmail,
  checkHandle,
  checkLoginEmail,
  checkLoginPassword,
  checkPassword,
  safeNext,
} from './validation'

describe('メールアドレス', () => {
  it('前後の空白を取ってから確かめる', () => {
    expect(checkEmail('  taro@example.com ')).toBeNull()
    expect(checkEmail('   ')).toBe('メールアドレスを入れてください')
  })

  it('254字までは通し、255字は断る', () => {
    const local = 'a'.repeat(64)
    const at254 = `${local}@${'b'.repeat(185)}.com`
    expect(at254).toHaveLength(254)
    expect(checkEmail(at254)).toBeNull()
    expect(checkEmail(`a${at254}`)).toBe('メールアドレスは254文字以内にしてください')
  })

  it('形が違う・制御文字は断る', () => {
    expect(checkEmail('taro@example')).toBe('メールアドレスの形が正しくありません')
    expect(checkEmail('ta ro@example.com')).toBe('メールアドレスの形が正しくありません')
    expect(checkEmail('taro\u0000@example.com')).toBe('メールアドレスに使えない文字が入っています')
  })

  it('前後の NBSP・全角の空白は取って通し、途中の NBSP・ゼロ幅の空白は断る', () => {
    expect(checkEmail('taro@example.com\u00a0')).toBeNull()
    expect(checkEmail('\u3000taro@example.com\ufeff')).toBeNull()
    expect(checkEmail('\u00a0\u3000')).toBe('メールアドレスを入れてください')
    expect(checkEmail('taro\u00a0@example.com')).toBe('メールアドレスの形が正しくありません')
    expect(checkEmail('ta\u200bro@example.com')).toBe('メールアドレスの形が正しくありません')
    expect(checkEmail('\u200btaro@example.com')).toBe('メールアドレスの形が正しくありません')
    expect(checkEmail('taro@exa\u200dmple.com')).toBe('メールアドレスの形が正しくありません')
  })
})

describe('パスワード', () => {
  it('8字と64字は通し、7字と65字は断る', () => {
    expect(checkPassword('abcdef12')).toBeNull()
    expect(checkPassword(`a1${'b'.repeat(62)}`)).toBeNull()
    expect(checkPassword('abcdef1')).toBe('パスワードは8〜64文字にしてください')
    expect(checkPassword(`a1${'b'.repeat(63)}`)).toBe('パスワードは8〜64文字にしてください')
    expect(checkPassword('')).toBe('パスワードを入れてください')
  })

  it('英字と数字の両方が要る', () => {
    expect(checkPassword('abcdefgh')).toBe('パスワードには英字と数字を両方入れてください')
    expect(checkPassword('12345678')).toBe('パスワードには英字と数字を両方入れてください')
  })

  it('72バイトを超えたら断る（日本語は1字3バイト）', () => {
    // a1b（3バイト）＋あ×23（69バイト）＝72バイトは通す。あ×24 の 74バイトは断る
    expect(checkPassword(`a1b${'あ'.repeat(23)}`)).toBeNull()
    expect(checkPassword(`a1${'あ'.repeat(24)}`)).toBe(
      'パスワードが長すぎます。日本語などの文字を減らしてください',
    )
  })
})

describe('ユーザーID', () => {
  it('3〜15字の小文字の英字・数字・_ だけ', () => {
    expect(checkHandle('abc')).toBeNull()
    expect(checkHandle('a'.repeat(15))).toBeNull()
    expect(checkHandle('ab')).toBe('ユーザーIDは小文字の英字・数字・_ で3〜15文字にしてください')
    expect(checkHandle('a'.repeat(16))).toBe(
      'ユーザーIDは小文字の英字・数字・_ で3〜15文字にしてください',
    )
    expect(checkHandle('Taro')).toBe('ユーザーIDは小文字の英字・数字・_ で3〜15文字にしてください')
    expect(checkHandle('')).toBe('ユーザーIDを入れてください')
  })

  it('住所の名前とぶつかる言葉は使えない', () => {
    expect(checkHandle('login')).toBe('このユーザーIDは使えません')
  })
})

describe('表示名', () => {
  it('前後の空白を取って1〜50字', () => {
    expect(checkDisplayName(' 太郎 ')).toBeNull()
    expect(checkDisplayName('あ'.repeat(50))).toBeNull()
    expect(checkDisplayName('あ'.repeat(51))).toBe('表示名は50文字以内にしてください')
    expect(checkDisplayName('   ')).toBe('表示名を入れてください')
    expect(checkDisplayName('\u00a0太郎\u00a0')).toBeNull()
    expect(checkDisplayName(`${'あ'.repeat(50)}\u00a0`)).toBeNull()
  })

  it('見えない文字だけ・制御文字は断る', () => {
    expect(checkDisplayName('\u200b\u3164')).toBe('表示名を入れてください')
    expect(checkDisplayName('太\u0007郎')).toBe('表示名に使えない文字が入っています')
  })
})

describe('ログインの欄', () => {
  it('空かどうかだけを見る', () => {
    expect(checkLoginEmail(' ')).toBe('メールアドレスを入れてください')
    expect(checkLoginEmail('x')).toBeNull()
    expect(checkLoginEmail('\u00a0\u3000')).toBe('メールアドレスを入れてください')
    expect(checkLoginPassword('')).toBe('パスワードを入れてください')
    expect(checkLoginPassword(' ')).toBeNull()
  })
})

describe('ログインのあとに移る先', () => {
  it('自分のサイトの中の住所だけを通す', () => {
    expect(safeNext('/users/taro?tab=likes')).toBe('/users/taro?tab=likes')
    expect(safeNext(null)).toBe('/')
    expect(safeNext('https://evil.example')).toBe('/')
    expect(safeNext('//evil.example')).toBe('/')
    expect(safeNext('/\\evil.example')).toBe('/')
  })

  it('タブ・改行などの制御文字が入った住所は、トップにする（ブラウザが取りのぞくと、ほかのサイトになる）', () => {
    expect(safeNext('/\t/evil.example')).toBe('/')
    expect(safeNext('/\n/evil.example')).toBe('/')
    expect(safeNext('/users\u0085')).toBe('/')
  })

  it('ブラウザと同じ読み方で、自分のサイトの住所に直して返す', () => {
    expect(safeNext('/users/taro?tab=likes#top')).toBe('/users/taro?tab=likes#top')
    expect(safeNext('/a/../settings')).toBe('/settings')
    expect(safeNext('javascript:alert(1)')).toBe('/')
  })
})
