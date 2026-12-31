import { useEffect, useRef, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'

/** 開いているモーダルの順番。重なっているときは、いちばん上だけが Esc・Tab に反応する */
const openStack: symbol[] = []

/** Tab で選べる所。隠したファイルの欄（画像を選ぶ。ボタンから開く）は入れない */
const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]):not([hidden]):not([tabindex="-1"]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

interface ModalProps {
  /** 読み上げで伝える名前 */
  label: string
  /** dialog（ふつう）か alertdialog（確認） */
  role?: 'dialog' | 'alertdialog'
  /** Esc・外側を押した・「×」で閉じたいとき。閉じてよいかは呼ぶ側が決める */
  onRequestClose: () => void
  /** 開いたときに選択を置く所。なければ中の最初のボタンなど */
  initialFocusRef?: RefObject<HTMLElement | null>
  /** 開いたときに選択を置く所を、枠の中から探す（例：textarea）。initialFocusRef がないとき */
  initialFocusSelector?: string
  /** 枠の見た目（大きさ・角の丸み） */
  className?: string
  /** 枠を白くしない（画像を大きく出すとき。見本の .image-viewer） */
  bare?: boolean
  children: ReactNode
}

/**
 * 画面の上に重ねて出す枠（S-05・S-06・画像を大きく出す）。
 * - Esc で onRequestClose を呼ぶ
 * - Tab の選択を、枠の外に出さない（N-24）
 * - 閉じたら、開く前に選んでいた所へ選択を戻す
 * - 開いている間は、うしろの画面をスクロールさせない
 */
export function Modal({
  label,
  role = 'dialog',
  onRequestClose,
  initialFocusRef,
  initialFocusSelector,
  className = '',
  bare = false,
  children,
}: ModalProps) {
  const boxRef = useRef<HTMLDivElement>(null)
  const requestCloseRef = useRef(onRequestClose)

  useEffect(() => {
    requestCloseRef.current = onRequestClose
  }, [onRequestClose])

  useEffect(() => {
    const id = Symbol('modal')
    openStack.push(id)
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    document.body.style.overflow = 'hidden'

    const box = boxRef.current
    const wanted = initialFocusSelector
      ? box?.querySelector<HTMLElement>(initialFocusSelector)
      : null
    const first = box?.querySelector<HTMLElement>(FOCUSABLE)
    ;(initialFocusRef?.current ?? wanted ?? first ?? box)?.focus()

    const onKeyDown = (event: KeyboardEvent) => {
      if (openStack[openStack.length - 1] !== id || !box) {
        return
      }
      // 日本語の変換中のキー（変換の取り消しの Esc など）は、変換に任せる（2026-12-27 の点検 D）。
      // 古い Safari などは isComposing を付けず、keyCode 229 で知らせる
      if (event.isComposing || event.keyCode === 229) {
        return
      }
      if (event.key === 'Escape') {
        event.preventDefault()
        requestCloseRef.current()
        return
      }
      if (event.key !== 'Tab') {
        return
      }
      const focusables = Array.from(box.querySelectorAll<HTMLElement>(FOCUSABLE))
      if (focusables.length === 0) {
        event.preventDefault()
        return
      }
      const firstItem = focusables[0]
      const lastItem = focusables[focusables.length - 1]
      const active = document.activeElement
      if (event.shiftKey && (active === firstItem || !box.contains(active))) {
        event.preventDefault()
        lastItem?.focus()
      } else if (!event.shiftKey && (active === lastItem || !box.contains(active))) {
        event.preventDefault()
        firstItem?.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown)

    return () => {
      document.removeEventListener('keydown', onKeyDown)
      openStack.splice(openStack.indexOf(id), 1)
      if (openStack.length === 0) {
        document.body.style.overflow = ''
      }
      if (previous?.isConnected) {
        previous.focus()
      }
    }
  }, [initialFocusRef, initialFocusSelector])

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto bg-black/40 sm:px-4 sm:py-[5vh]"
      onMouseDown={(event) => {
        // 枠の外（暗い所）を押したときだけ閉じる
        if (event.target === event.currentTarget) {
          onRequestClose()
        }
      }}
    >
      <div
        ref={boxRef}
        role={role}
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        className={`outline-none ${bare ? '' : 'w-full bg-white'} ${className}`}
      >
        {children}
      </div>
    </div>,
    document.body,
  )
}
