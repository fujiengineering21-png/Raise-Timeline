import { useEffect, useRef } from 'react'

/** いちばん下の、この距離（px）手前まで来たら、続きを読む（R-206。モックと同じ） */
const ROOT_MARGIN = '300px'

interface LoadMoreTriggerProps {
  onVisible: () => void
}

/**
 * 一覧のいちばん下に置く、見えない目印。見える所まで来たら onVisible を呼ぶ。
 * 続きを読んだあとも目印が見えたままのとき（一覧が短いとき）は、
 * 呼ぶ側が key を変えて作り直すと、もう一度呼ばれる
 */
export function LoadMoreTrigger({ onVisible }: LoadMoreTriggerProps) {
  const ref = useRef<HTMLDivElement>(null)
  const onVisibleRef = useRef(onVisible)

  useEffect(() => {
    onVisibleRef.current = onVisible
  }, [onVisible])

  useEffect(() => {
    const target = ref.current
    if (!target || typeof IntersectionObserver === 'undefined') {
      return
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          onVisibleRef.current()
        }
      },
      { rootMargin: ROOT_MARGIN },
    )
    observer.observe(target)
    return () => observer.disconnect()
  }, [])

  return <div ref={ref} className="h-px" aria-hidden="true" />
}
