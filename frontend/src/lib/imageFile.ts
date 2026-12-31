import { readImageSize } from './imageSize'

/** 画像の種類。投稿の画像（03 の R-304）とアイコン（06 の R-606）で、断るときの文が違う */
export type ImageKind = 'post' | 'icon'

/**
 * 入力欄の画像をどうするか（送るときにサーバーへ伝える）。
 * - keep：そのまま（新しい投稿なら、画像なし）
 * - remove：今の画像を外す（編集のとき）
 * - replace：選んだ画像を付ける・差し替える
 */
export type ImageChange = { type: 'keep' } | { type: 'remove' } | { type: 'replace'; file: File }

export const KEEP_IMAGE: ImageChange = { type: 'keep' }

/** 大きさの上限（5MB。03・06 の5章）。サーバーと同じ */
export const IMAGE_MAX_BYTES = 5 * 1024 * 1024

/** 縦横の上限（2026-12-30 に決めた。投稿とアイコンの両方） */
export const IMAGE_MAX_SIDE = 4096

/** ファイルを選ぶ画面で、選べる形式（ほかの形式も選べてしまうので、選んだあとにも確かめる） */
export const IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp'

export const IMAGE_TOO_BIG = '画像は縦横4096ピクセルまでです'

export const IMAGE_LOAD_FAILED = '画像を読み込めませんでした'

const ICON_MESSAGE = '画像は JPEG・PNG・WebP、5MBまでです'

const MESSAGES: Record<ImageKind, { format: string; size: string }> = {
  post: { format: '画像は JPEG・PNG・WebP を選んでください', size: '画像は5MBまでです' },
  icon: { format: ICON_MESSAGE, size: ICON_MESSAGE },
}

/** ファイルの中身の先頭の印で、JPEG・PNG・WebP かを確かめる（拡張子は見ない。03 の5章） */
export async function isSupportedImage(file: Blob): Promise<boolean> {
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  const at = (index: number) => head[index]
  const isJpeg = at(0) === 0xff && at(1) === 0xd8 && at(2) === 0xff
  const isPng = at(0) === 0x89 && at(1) === 0x50 && at(2) === 0x4e && at(3) === 0x47
  const isWebp =
    at(0) === 0x52 &&
    at(1) === 0x49 &&
    at(2) === 0x46 &&
    at(3) === 0x46 &&
    at(8) === 0x57 &&
    at(9) === 0x45 &&
    at(10) === 0x42 &&
    at(11) === 0x50
  return isJpeg || isPng || isWebp
}

/**
 * 動く WebP（アニメーション）か。拡張形式（VP8X）の「動く画像」の印を見る。
 * 動く WebP は使えない（2026-12-31 の点検 H1。サーバーでも断る）
 */
export async function isAnimatedWebp(file: Blob): Promise<boolean> {
  const head = new Uint8Array(await file.slice(0, 21).arrayBuffer())
  const text = (from: number) => String.fromCharCode(...head.slice(from, from + 4))
  return text(8) === 'WEBP' && text(12) === 'VP8X' && ((head[20] ?? 0) & 0x02) !== 0
}

/**
 * 選んだ画像を、送る前に確かめる（選んだ時点で知らせる。03・06 の6章）。
 * 大きさ → 形式（動く WebP も断る） → 開けるか → 縦横 の順。問題がなければ null、あれば画面に出す文。
 * 中身が読めない（選んだあとにファイルを移したなど）ときも「画像を読み込めませんでした」を返し、
 * 失敗を投げない（投げると、画面が「確認中」のまま止まる。点検 L1）
 */
export async function checkImageFile(file: File, kind: ImageKind): Promise<string | null> {
  if (file.size > IMAGE_MAX_BYTES) {
    return MESSAGES[kind].size
  }
  try {
    if (!(await isSupportedImage(file)) || (await isAnimatedWebp(file))) {
      return MESSAGES[kind].format
    }
    const { width, height } = await readImageSize(file)
    return width > IMAGE_MAX_SIDE || height > IMAGE_MAX_SIDE ? IMAGE_TOO_BIG : null
  } catch {
    return IMAGE_LOAD_FAILED
  }
}

/**
 * 画像を送る形（FormData）にする。文字の項目と、画像の変え方を入れる。
 * fileField は画像の項目の名前、removeField は「外す」の項目の名前
 */
export function imageForm(
  fields: Record<string, string>,
  change: ImageChange,
  fileField: string,
  removeField: string,
): FormData {
  const form = new FormData()
  for (const [name, value] of Object.entries(fields)) {
    form.append(name, value)
  }
  if (change.type === 'replace') {
    form.append(fileField, change.file)
  } else if (change.type === 'remove') {
    form.append(removeField, 'true')
  }
  return form
}
