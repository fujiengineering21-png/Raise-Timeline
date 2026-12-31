import { beforeEach, describe, expect, it, vi } from 'vitest'
import { animatedWebpFile, imageFile, stillExtendedWebpFile, unreadableFile } from '../test/images'
import {
  checkImageFile,
  IMAGE_LOAD_FAILED,
  IMAGE_MAX_BYTES,
  IMAGE_TOO_BIG,
  imageForm,
  isSupportedImage,
  KEEP_IMAGE,
} from './imageFile'
import { readImageSize } from './imageSize'

vi.mock('./imageSize', () => ({ readImageSize: vi.fn() }))

const readSize = vi.mocked(readImageSize)

beforeEach(() => {
  readSize.mockReset()
  readSize.mockResolvedValue({ width: 800, height: 600 })
})

describe('isSupportedImage（中身の先頭の印で見分ける）', () => {
  it.each(['png', 'jpeg', 'webp'] as const)('%s は使える', async (format) => {
    expect(await isSupportedImage(imageFile(format))).toBe(true)
  })

  it('GIF は、名前が .png でも使えない', async () => {
    expect(await isSupportedImage(imageFile('gif', 'fake.png'))).toBe(false)
  })

  it('短すぎるファイルは使えない', async () => {
    expect(await isSupportedImage(new Blob([new Uint8Array([0xff])]))).toBe(false)
  })
})

describe('checkImageFile（選んだ時点で確かめる。03・06 の6章）', () => {
  it('問題がなければ null', async () => {
    expect(await checkImageFile(imageFile('jpeg'), 'post')).toBeNull()
  })

  it('5MB をちょうどは通し、1バイトでも超えたら断る', async () => {
    expect(await checkImageFile(imageFile('png', 'a.png', IMAGE_MAX_BYTES), 'post')).toBeNull()
    const big = imageFile('png', 'a.png', IMAGE_MAX_BYTES + 1)
    expect(await checkImageFile(big, 'post')).toBe('画像は5MBまでです')
    expect(await checkImageFile(big, 'icon')).toBe('画像は JPEG・PNG・WebP、5MBまでです')
  })

  it('形式が違えば、投稿とアイコンで決まった文を返す', async () => {
    const gif = imageFile('gif')
    expect(await checkImageFile(gif, 'post')).toBe('画像は JPEG・PNG・WebP を選んでください')
    expect(await checkImageFile(gif, 'icon')).toBe('画像は JPEG・PNG・WebP、5MBまでです')
    expect(readSize).not.toHaveBeenCalled()
  })

  it('縦か横が4096を超えたら断る（ちょうど4096は通す）', async () => {
    readSize.mockResolvedValueOnce({ width: 4096, height: 4096 })
    expect(await checkImageFile(imageFile(), 'post')).toBeNull()
    readSize.mockResolvedValueOnce({ width: 4097, height: 10 })
    expect(await checkImageFile(imageFile(), 'post')).toBe(IMAGE_TOO_BIG)
    readSize.mockResolvedValueOnce({ width: 10, height: 4097 })
    expect(await checkImageFile(imageFile(), 'icon')).toBe(IMAGE_TOO_BIG)
  })

  it('動く WebP は、形式の文で断る。止まった拡張形式の WebP は通す（点検 H1）', async () => {
    expect(await checkImageFile(animatedWebpFile(), 'post')).toBe(
      '画像は JPEG・PNG・WebP を選んでください',
    )
    expect(await checkImageFile(animatedWebpFile(), 'icon')).toBe(
      '画像は JPEG・PNG・WebP、5MBまでです',
    )
    expect(await checkImageFile(stillExtendedWebpFile(), 'post')).toBeNull()
  })

  it('選んだあとに中身が読めなくなったら「画像を読み込めませんでした」（点検 L1）', async () => {
    expect(await checkImageFile(unreadableFile(), 'post')).toBe(IMAGE_LOAD_FAILED)
  })

  it('開けない画像（壊れている）は「画像を読み込めませんでした」', async () => {
    readSize.mockRejectedValueOnce(new Error('broken'))
    expect(await checkImageFile(imageFile(), 'post')).toBe(IMAGE_LOAD_FAILED)
  })
})

describe('imageForm（送る形にする）', () => {
  it('付ける・差し替えるときは、画像を入れる', () => {
    const file = imageFile()
    const form = imageForm({ body: '本文' }, { type: 'replace', file }, 'image', 'removeImage')
    expect(form.get('body')).toBe('本文')
    expect(form.get('image')).toBeInstanceOf(File)
    expect(form.has('removeImage')).toBe(false)
  })

  it('外すときは、外す印だけを入れる', () => {
    const form = imageForm({ body: '本文' }, { type: 'remove' }, 'image', 'removeImage')
    expect(form.get('removeImage')).toBe('true')
    expect(form.has('image')).toBe(false)
  })

  it('そのままのときは、文字の項目だけ', () => {
    const form = imageForm({ displayName: '太郎', bio: '' }, KEEP_IMAGE, 'icon', 'removeIcon')
    expect([...form.keys()]).toEqual(['displayName', 'bio'])
  })
})
