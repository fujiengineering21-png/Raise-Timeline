import { useCallback, useEffect, useState } from 'react'
import { fetchHasNew, type TimelineTab } from '../posts/postApi'

/** 新しい投稿があるかを確かめる間隔（ミリ秒） */
export const NEW_POSTS_CHECK_MS = 30_000

interface NewPostsCheck {
  /** 最後に最新を読んだあとに、ほかの人の新しい投稿がある */
  hasNew: boolean
  /** お知らせを消す（押して読み直すとき） */
  dismiss: () => void
}

/**
 * 新しい投稿のお知らせ（R-212）。WebSocket は使わず、30秒ごとに「あるか」だけを聞く。
 * - since：最後に最新を読んだときの、いちばん上の ID。投稿がまだ1件もないときは 0。
 *   読み込み中・読めなかったとき（null）は聞かない
 * - あったら、読み直すまで聞くのをやめる
 * - 画面が裏にある（別のタブ・最小化）間は聞かない。戻ったら、すぐ1回聞く
 * - 失敗しても何も出さない。次の30秒で、また聞く
 * - 他の人の投稿は、一覧に自動では入れない（R-207）。知らせるだけ
 */
export function useNewPostsCheck(tab: TimelineTab, since: number | null): NewPostsCheck {
  const key = since === null ? null : `${tab}:${since}`
  // 新しい投稿を見つけたときの key。tab か since が変われば（読み直せば）、お知らせは消える
  const [foundFor, setFoundFor] = useState<string | null>(null)
  const hasNew = key !== null && foundFor === key

  useEffect(() => {
    if (key === null || since === null || hasNew) {
      return
    }
    let active = true
    let checking = false
    const check = () => {
      if (checking || document.visibilityState === 'hidden') {
        return
      }
      checking = true
      fetchHasNew(tab, since)
        .then(
          (found) => {
            if (active && found) {
              setFoundFor(key)
            }
          },
          () => {
            // 黙って、次の30秒を待つ（つながらないことを、何度も知らせない）
          },
        )
        .finally(() => {
          checking = false
        })
    }
    const timer = setInterval(check, NEW_POSTS_CHECK_MS)
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        check()
      }
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      active = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [tab, since, key, hasNew])

  const dismiss = useCallback(() => setFoundFor(null), [])
  return { hasNew, dismiss }
}
