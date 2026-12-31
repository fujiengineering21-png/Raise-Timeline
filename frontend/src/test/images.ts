import { fireEvent, within } from '@testing-library/react'
import { vi } from 'vitest'

/** 中身の先頭の印（03 の5章。拡張子ではなく、これで形式を見分ける） */
const SIGNATURES = {
  png: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  jpeg: [0xff, 0xd8, 0xff, 0xe0],
  webp: [0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50],
  gif: [0x47, 0x49, 0x46, 0x38, 0x39, 0x61],
} as const

export type TestImageFormat = keyof typeof SIGNATURES

/**
 * 試しの画像ファイル。先頭の印だけ本物で、残りは0で埋める（jsdom では画像を開かないので、これで足りる）。
 * size はファイルの大きさ（バイト）
 */
export function imageFile(
  format: TestImageFormat = 'png',
  name = `photo.${format}`,
  size = 64,
): File {
  const bytes = new Uint8Array(Math.max(size, SIGNATURES[format].length))
  bytes.set(SIGNATURES[format])
  const type = format === 'jpeg' ? 'image/jpeg' : `image/${format}`
  return new File([bytes], name, { type })
}

/**
 * 拡張形式（VP8X）の WebP の頭。flags に 0x02 を入れると「動く画像」になる（点検 H1）。
 * 先頭のかたまりの印だけ本物で、絵のデータは入れない
 */
function extendedWebp(flags: number): File {
  const bytes = new Uint8Array(64)
  bytes.set(SIGNATURES.webp)
  bytes.set([0x56, 0x50, 0x38, 0x58, 0x0a, 0x00, 0x00, 0x00, flags], 12)
  return new File([bytes], 'photo.webp', { type: 'image/webp' })
}

/** 動く WebP（アニメーション） */
export function animatedWebpFile(): File {
  return extendedWebp(0x02)
}

/** 動かない、拡張形式の WebP（透明度の印だけ立てる） */
export function stillExtendedWebpFile(): File {
  return extendedWebp(0x10)
}

/**
 * 選んだあとに、中身が読めなくなったファイル（移した・クラウドにだけあるなど。点検 L1）。
 * 中身を読もうとすると失敗する
 */
export function unreadableFile(): File {
  const file = imageFile('png')
  Object.defineProperty(file, 'slice', {
    value: () => ({
      arrayBuffer: () => Promise.reject(new DOMException('読めません', 'NotReadableError')),
    }),
  })
  return file
}

/**
 * 仮の住所（object URL）の作り物。作った住所と、片付けた住所を覚える。
 * jsdom の本物は、画像を出せない住所を返すので、見分けやすい名前にする
 */
export function stubObjectUrls() {
  let count = 0
  const created: string[] = []
  const revoked: string[] = []
  vi.spyOn(URL, 'createObjectURL').mockImplementation(() => {
    count += 1
    const url = `blob:test/${count}`
    created.push(url)
    return url
  })
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation((url: string) => {
    revoked.push(url)
  })
  return { created, revoked }
}

/**
 * 入力欄の「画像を選ぶ」で、ファイルを選んだことにする。
 * 選べる形式（accept）で絞らずに渡す（GIF や偽の拡張子も、画面で断るかを試すため）
 */
export function chooseFile(container: HTMLElement, file: File): void {
  const input = within(container).getByTestId('image-input')
  fireEvent.change(input, { target: { files: [file] } })
}
