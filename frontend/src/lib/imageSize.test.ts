import { afterEach, describe, expect, it, vi } from 'vitest'
import { stubObjectUrls } from '../test/images'
import { readImageSize } from './imageSize'

/** 読み込みの結果を、テストで決められる画像の作り物 */
class FakeImage {
  static next: { width: number; height: number } | null = null
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  naturalWidth = 0
  naturalHeight = 0

  set src(_url: string) {
    const size = FakeImage.next
    queueMicrotask(() => {
      if (size) {
        this.naturalWidth = size.width
        this.naturalHeight = size.height
        this.onload?.()
      } else {
        this.onerror?.()
      }
    })
  }
}

afterEach(() => {
  FakeImage.next = null
})

describe('readImageSize', () => {
  it('縦横を読み、仮の住所を片付ける', async () => {
    const urls = stubObjectUrls()
    vi.stubGlobal('Image', FakeImage)
    FakeImage.next = { width: 1200, height: 800 }

    await expect(readImageSize(new Blob(['x']))).resolves.toEqual({ width: 1200, height: 800 })
    expect(urls.revoked).toEqual(urls.created)
  })

  it('開けなければ失敗にし、仮の住所を片付ける', async () => {
    const urls = stubObjectUrls()
    vi.stubGlobal('Image', FakeImage)

    await expect(readImageSize(new Blob(['x']))).rejects.toThrow()
    expect(urls.revoked).toEqual(urls.created)
  })
})
