import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react'
import { checkImageFile, IMAGE_LOAD_FAILED, type ImageKind } from '../lib/imageFile'
import { useToast } from './useToast'

/** 選んだ画像と、見本に出すための仮の住所（object URL） */
export interface PickedImage {
  file: File
  url: string
}

export interface PickedImageState {
  /** 選んで、確かめが通った画像。まだなら null */
  picked: PickedImage | null
  /** 選んだ画像を確かめている間 */
  checking: boolean
  /** ファイルの欄の onChange に渡す。確かめが通ったら true（だめならお知らせを出して false） */
  choose: (event: ChangeEvent<HTMLInputElement>) => Promise<boolean>
  /** 選んだ画像を捨てる */
  clear: () => void
}

/**
 * 画像を選んで、送る前に確かめる（投稿の画像とアイコンで共通。03・06 の6章）。
 * - 選んだ時点で、大きさ・形式・開けるか・縦横を確かめ、だめならお知らせで出す
 * - 見本の仮の住所は、選び直した・捨てた・画面を閉じたときに片付ける
 * - 確かめている間に画面を閉じたら、仮の住所を作らない
 */
export function usePickedImage(kind: ImageKind): PickedImageState {
  const showToast = useToast()
  const [picked, setPicked] = useState<PickedImage | null>(null)
  const [checking, setChecking] = useState(false)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  useEffect(() => {
    if (!picked) {
      return
    }
    return () => URL.revokeObjectURL(picked.url)
  }, [picked])

  const choose = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0]
      // 同じファイルをもう一度選んでも、選んだことが分かるように空に戻す
      event.target.value = ''
      if (!file) {
        return false
      }
      setChecking(true)
      // 確かめが思わぬ失敗をしても、「確認中」のまま止めない（点検 L1）
      const problem = await checkImageFile(file, kind).catch(() => IMAGE_LOAD_FAILED)
      if (!mountedRef.current) {
        return false
      }
      setChecking(false)
      if (problem) {
        showToast(problem)
        return false
      }
      setPicked({ file, url: URL.createObjectURL(file) })
      return true
    },
    [kind, showToast],
  )

  const clear = useCallback(() => setPicked(null), [])

  return { picked, checking, choose, clear }
}
