import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { ToastContext } from './toastContext'

/** お知らせを出しておく時間（ミリ秒） */
export const TOAST_DURATION_MS = 4000

interface Toast {
  id: number
  message: string
}

interface ToastProviderProps {
  children: ReactNode
}

/**
 * お知らせ（画面設計 3.1：画面の下に出し、数秒で消す）。
 * スマホの幅では、下のメニューと「投稿する」の丸いボタンに重ならない高さに出す
 */
export function ToastProvider({ children }: ToastProviderProps) {
  const [toasts, setToasts] = useState<readonly Toast[]>([])
  const nextId = useRef(1)
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>())

  useEffect(() => {
    const pending = timers.current
    return () => {
      pending.forEach(clearTimeout)
      pending.clear()
    }
  }, [])

  const show = useCallback((message: string) => {
    const id = nextId.current++
    setToasts((current) => [...current, { id, message }])
    const timer = setTimeout(() => {
      timers.current.delete(timer)
      setToasts((current) => current.filter((toast) => toast.id !== id))
    }, TOAST_DURATION_MS)
    timers.current.add(timer)
  }, [])

  return (
    <ToastContext value={show}>
      {children}
      <div
        className="pointer-events-none fixed bottom-[140px] left-1/2 z-[200] sm:bottom-6 flex -translate-x-1/2 flex-col items-center gap-2"
        role="status"
        aria-live="polite"
      >
        {toasts.map((toast) => (
          <p
            key={toast.id}
            className="m-0 max-w-[90vw] rounded-lg bg-primary px-5 py-3 text-white shadow-lg"
          >
            {toast.message}
          </p>
        ))}
      </div>
    </ToastContext>
  )
}
