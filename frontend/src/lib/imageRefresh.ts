import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'

/**
 * 画像の住所（署名付き URL）は15分で切れる。切れた画像が読めなかったら、
 * 画像の住所が入ったデータを読み直して、新しい住所をもらう。
 *
 * 読み直しは1分に1回まで。画像が消えているなど、読み直しても読めないときに、
 * 何度も読み直し続けないため
 */
export const IMAGE_REFRESH_INTERVAL_MS = 60_000

/** 画像の住所が入ったデータ（覚えている所の名前の頭） */
const IMAGE_QUERY_ROOTS: readonly string[] = [
  'timeline',
  'post',
  'comments',
  'profile',
  'follows',
  'userSearch',
]

let lastRefreshAt = Number.NEGATIVE_INFINITY

/** 読み直すときに、ほかにも知らせる所（ログイン中の人の情報。左のメニューのアイコン） */
const listeners = new Set<() => void>()

/** 読み直すときに呼んでほしい関数を足す。返す関数で外す */
export function onImageRefresh(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/**
 * 画像の住所を読み直す。前の読み直しから1分たっていなければ、何もしない。
 * 読み直したら true
 */
export function refreshImageUrls(client: QueryClient, now: number = Date.now()): boolean {
  if (now - lastRefreshAt < IMAGE_REFRESH_INTERVAL_MS) {
    return false
  }
  lastRefreshAt = now
  void client.invalidateQueries({
    predicate: (query) => IMAGE_QUERY_ROOTS.includes(String(query.queryKey[0])),
  })
  for (const listener of listeners) {
    listener()
  }
  return true
}

/** 画像が読めなかったときに呼ぶ関数（img の onError に渡す） */
export function useImageErrorRefresh(): () => void {
  const client = useQueryClient()
  return useCallback(() => {
    refreshImageUrls(client)
  }, [client])
}

/** テストのたびに、前のテストの読み直しの時刻を消す */
export function resetImageRefresh(): void {
  lastRefreshAt = Number.NEGATIVE_INFINITY
  listeners.clear()
}
