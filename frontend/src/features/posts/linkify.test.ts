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

  // 2026-12-27 の点検（B）：空白で区切るだけだと、日本語の文まで URL に入っていた
  it('URL のすぐ後ろに日本語が続いても、日本語はリンクに入れない', () => {
    expect(splitLinks('詳しくはhttps://example.com/aを見てね。')).toEqual([
      { text: '詳しくは', isLink: false },
      { text: 'https://example.com/a', isLink: true },
      { text: 'を見てね。', isLink: false },
    ])
    expect(splitLinks('（https://example.com）')).toEqual([
      { text: '（', isLink: false },
      { text: 'https://example.com', isLink: true },
      { text: '）', isLink: false },
    ])
  })

  it('最後の句読点と、対になっていない閉じかっこはリンクに入れない', () => {
    expect(splitLinks('見て https://example.com/a. ね')).toEqual([
      { text: '見て ', isLink: false },
      { text: 'https://example.com/a', isLink: true },
      { text: '. ね', isLink: false },
    ])
    expect(splitLinks('(https://example.com/a),')).toEqual([
      { text: '(', isLink: false },
      { text: 'https://example.com/a', isLink: true },
      { text: '),', isLink: false },
    ])
  })

  it('URL の中のかっこ・検索の部分・# はそのまま残す', () => {
    const wiki = 'https://en.wikipedia.org/wiki/Foo_(bar)'
    expect(splitLinks(wiki)).toEqual([{ text: wiki, isLink: true }])
    const query = 'https://example.com/s?q=1&x=%E3%81%82#top'
    expect(splitLinks(query)).toEqual([{ text: query, isLink: true }])
  })

  it('https:// のあとに何もなければ、リンクにしない', () => {
    expect(splitLinks('https://。')).toEqual([{ text: 'https://。', isLink: false }])
    expect(splitLinks('https://.')).toEqual([{ text: 'https://.', isLink: false }])
  })
})
