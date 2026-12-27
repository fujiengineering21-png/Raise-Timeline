import { useEffect, useRef, useState } from 'react'

/** この距離（px）より下に引っぱって離すと、最新を読む */
export const PULL_THRESHOLD = 70

/**
 * スマホで、画面のいちばん上から下に引っぱると、最新を読む（R-207）。
 * 返すのは、今どれだけ引っぱっているか（px。引っぱっていなければ 0）
 */
export function usePullToRefresh(onRefresh: () => void): number {
  const [distance, setDistance] = useState(0)
  const onRefreshRef = useRef(onRefresh)

  useEffect(() => {
    onRefreshRef.current = onRefresh
  }, [onRefresh])

  useEffect(() => {
    let startY: number | null = null
    let pulled = 0

    const onStart = (event: TouchEvent) => {
      // いちばん上にいるときだけ。モーダルを開いている間（うしろが止まっている）は使わない
      const atTop = window.scrollY <= 0 && document.body.style.overflow !== 'hidden'
      const touch = event.touches[0]
      startY = atTop && event.touches.length === 1 && touch ? touch.clientY : null
      pulled = 0
    }
    const onMove = (event: TouchEvent) => {
      const touch = event.touches[0]
      if (startY === null || !touch) {
        return
      }
      pulled = Math.max(0, touch.clientY - startY)
      setDistance(Math.min(pulled, PULL_THRESHOLD * 1.5))
    }
    const onEnd = () => {
      if (startY !== null && pulled >= PULL_THRESHOLD) {
        onRefreshRef.current()
      }
      startY = null
      pulled = 0
      setDistance(0)
    }

    window.addEventListener('touchstart', onStart, { passive: true })
    window.addEventListener('touchmove', onMove, { passive: true })
    window.addEventListener('touchend', onEnd)
    window.addEventListener('touchcancel', onEnd)
    return () => {
      window.removeEventListener('touchstart', onStart)
      window.removeEventListener('touchmove', onMove)
      window.removeEventListener('touchend', onEnd)
      window.removeEventListener('touchcancel', onEnd)
    }
  }, [])

  return distance
}
