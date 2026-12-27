import { describe, expect, it } from 'vitest'
import { splitLinks } from './linkify'

describe('本文のリンク（R-305）', () => {
  it('https:// の部分だけをリンクにする', () => {
    expect(splitLinks('前 https://a.example/x 後')).toEqual([
      { text: '前 ', isLink: false },
      { text: 'https://a.example/x', isLink: true },
      { text: ' 後', isLink: false },
    ])
  })

  it('http:// はリンクにしない。リンクだけ・リンクなしも分けられる', () => {
    expect(splitLinks('http://a.example')).toEqual([{ text: 'http://a.example', isLink: false }])
    expect(splitLinks('https://a.example')).toEqual([{ text: 'https://a.example', isLink: true }])
    expect(splitLinks('')).toEqual([])
  })

  it('引用符と <> の前で切る（属性や HTML のつもりの文字をリンクに入れない）', () => {
    expect(splitLinks('"https://a.example/<b>"')).toEqual([
      { text: '"', isLink: false },
      { text: 'https://a.example/', isLink: true },
      { text: '<b>"', isLink: false },
    ])
  })
})
