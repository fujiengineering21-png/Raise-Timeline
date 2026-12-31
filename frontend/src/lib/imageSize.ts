/** 画像の縦横（ピクセル） */
export interface ImageSize {
  width: number
  height: number
}

/**
 * 画像を開いて、縦横を読む。開けない（壊れている）ときは失敗にする。
 * 仮の住所（object URL）は、読み終わったらすぐ片付ける
 */
export function readImageSize(file: Blob): Promise<ImageSize> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const image = new Image()
    image.onload = () => {
      URL.revokeObjectURL(url)
      resolve({ width: image.naturalWidth, height: image.naturalHeight })
    }
    image.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('画像を開けませんでした'))
    }
    image.src = url
  })
}
