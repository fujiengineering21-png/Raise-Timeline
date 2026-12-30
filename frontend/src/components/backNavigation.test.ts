import type { Location } from 'react-router'
import { describe, expect, it } from 'vitest'
import { canGoBackInApp } from './backNavigation'

function at(key: string): Location {
  return { pathname: '/users/taro', search: '', hash: '', state: null, key, mask: undefined }
}

describe('「戻る」で前の画面へ戻ってよいか', () => {
  it('ブラウザの履歴の番号が 0 なら、置き換えたあと（key が default でない）でも戻らない', () => {
    window.history.replaceState({ idx: 0, key: 'abc' }, '')
    expect(canGoBackInApp(at('abc'))).toBe(false)
  })

  it('番号が 1 以上なら戻る', () => {
    window.history.replaceState({ idx: 2, key: 'abc' }, '')
    expect(canGoBackInApp(at('abc'))).toBe(true)
  })

  it('番号がない（メモリの履歴）ときは、key で見分ける', () => {
    window.history.replaceState(null, '')
    expect(canGoBackInApp(at('default'))).toBe(false)
    expect(canGoBackInApp(at('abc'))).toBe(true)
  })
})
