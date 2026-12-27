import { describe, expect, it } from 'vitest'
import { formatCount, formatFullTime, formatRelativeTime } from './format'

// 2026年12月27日 15:00（日本時間）
const NOW = new Date('2026-12-27T06:00:00Z')

function ago(ms: number): string {
  return new Date(NOW.getTime() - ms).toISOString()
}

describe('時間の見せ方（R-209）', () => {
  it.each([
    [0, 'たった今'],
    [59_999, 'たった今'],
    [60_000, '1分前'],
    [59 * 60_000 + 59_999, '59分前'],
    [3_600_000, '1時間前'],
    [24 * 3_600_000 - 1, '23時間前'],
  ])('%i ミリ秒前は「%s」', (ms, expected) => {
    expect(formatRelativeTime(ago(ms), NOW)).toBe(expected)
  })

  it('24時間より前で今年なら「12月22日」', () => {
    expect(formatRelativeTime('2026-12-22T03:00:00Z', NOW)).toBe('12月22日')
  })

  it('去年より前なら「2025年12月22日」', () => {
    expect(formatRelativeTime('2025-12-22T03:00:00Z', NOW)).toBe('2025年12月22日')
  })

  it('日付は日本時間で決める（UTC では前の日でも、日本時間の日付を出す）', () => {
    // UTC 12月21日 20:00 = 日本時間 12月22日 05:00
    expect(formatRelativeTime('2026-12-21T20:00:00Z', NOW)).toBe('12月22日')
    // UTC 2025年12月31日 16:00 = 日本時間 2026年1月1日（今年）
    expect(formatRelativeTime('2025-12-31T16:00:00Z', NOW)).toBe('1月1日')
  })

  it('未来の時間（時計のずれ）は「たった今」', () => {
    expect(formatRelativeTime('2026-12-27T06:05:00Z', NOW)).toBe('たった今')
  })

  it('全部の日時は、日本時間で「2026年12月22日 09:05」の形', () => {
    expect(formatFullTime('2026-12-22T00:05:00Z')).toBe('2026年12月22日 09:05')
    expect(formatFullTime('2026-12-21T15:00:00Z')).toBe('2026年12月22日 00:00')
  })
})

describe('数の見せ方', () => {
  it.each([
    [0, '0'],
    [9_999, '9999'],
    [10_000, '1万'],
    [12_345, '1.2万'],
  ])('%i は「%s」', (n, expected) => {
    expect(formatCount(n)).toBe(expected)
  })
})
