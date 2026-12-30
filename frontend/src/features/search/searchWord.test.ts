import { describe, expect, it } from 'vitest'
import { normalizeSearchWord, searchWordError, SEARCH_WORD_TOO_LONG } from './searchWord'

// 検索の言葉の整え方（08 の5章）。サーバーの SearchWord.java と同じ決まり

describe('normalizeSearchWord', () => {
  it('前後の空白（全角も）を取り、先頭の @ を1つだけ取る', () => {
    expect(normalizeSearchWord('\u3000 @taro ')).toBe('taro')
    expect(normalizeSearchWord('@@taro')).toBe('@taro')
    expect(normalizeSearchWord('ta@ro')).toBe('ta@ro')
  })

  it('@ のあとの空白は残す（サーバーと同じ）', () => {
    expect(normalizeSearchWord('@ taro')).toBe(' taro')
  })

  it('空白だけ・@ だけなら空', () => {
    expect(normalizeSearchWord('   ')).toBe('')
    expect(normalizeSearchWord(' @ ')).toBe('')
  })
})

describe('searchWordError', () => {
  it('整えたあとで50字までなら null。51字からは「50字以内で入力してください」', () => {
    expect(searchWordError('あ'.repeat(50))).toBeNull()
    expect(searchWordError('あ'.repeat(51))).toBe(SEARCH_WORD_TOO_LONG)
    expect(SEARCH_WORD_TOO_LONG).toBe('50字以内で入力してください')
  })

  it('先頭の @ と前後の空白は、字数に数えない', () => {
    expect(searchWordError(`  @${'a'.repeat(50)}  `)).toBeNull()
  })

  it('絵文字は1字と数える', () => {
    expect(searchWordError('😀'.repeat(50))).toBeNull()
    expect(searchWordError('😀'.repeat(51))).toBe(SEARCH_WORD_TOO_LONG)
  })
})
