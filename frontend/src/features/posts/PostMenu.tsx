import { useEffect, useId, useRef, useState } from 'react'
import { ICON_BUTTON } from '../../components/buttonStyles'
import { Icon } from '../../components/icons'

interface PostMenuProps {
  /** ないときは「編集」を出さない（コメントは削除だけ。R-505・R-509） */
  onEdit?: () => void
  onDelete: () => void
}

const MENU_ITEM =
  'block w-full cursor-pointer border-none bg-transparent px-4 py-3 text-left font-bold hover:bg-hover focus-visible:bg-hover'

/**
 * 自分の投稿・コメントの「…」メニュー（編集・削除。R-312・R-505）。
 * 外を押す・Esc で閉じる。項目を選ぶと「…」に選択を戻してから進める
 * （開いたモーダルを閉じたとき、選択が「…」に戻るように）
 */
export function PostMenu({ onEdit, onDelete }: PostMenuProps) {
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const firstItemRef = useRef<HTMLButtonElement>(null)
  const menuId = useId()

  useEffect(() => {
    if (!open) {
      return
    }
    firstItemRef.current?.focus()
    const onPointerDown = (event: PointerEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        buttonRef.current?.focus()
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const choose = (action: () => void) => {
    setOpen(false)
    buttonRef.current?.focus()
    action()
  }

  return (
    <div ref={wrapRef} className="relative ml-auto">
      <button
        ref={buttonRef}
        type="button"
        aria-label="メニュー"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        className={`${ICON_BUTTON} -my-1.5 -mr-1.5 size-[30px]`}
        onClick={() => setOpen((current) => !current)}
      >
        <Icon name="more" />
      </button>
      {open && (
        <div
          id={menuId}
          role="menu"
          className="absolute top-8 right-0 z-20 min-w-40 rounded-xl bg-white py-1 shadow-[0_0_15px_rgba(101,119,134,0.2),0_0_3px_rgba(101,119,134,0.15)]"
        >
          {onEdit && (
            <button
              ref={firstItemRef}
              type="button"
              role="menuitem"
              className={MENU_ITEM}
              onClick={() => choose(onEdit)}
            >
              編集
            </button>
          )}
          <button
            ref={onEdit ? undefined : firstItemRef}
            type="button"
            role="menuitem"
            className={`${MENU_ITEM} text-danger-ink`}
            onClick={() => choose(onDelete)}
          >
            削除
          </button>
        </div>
      )}
    </div>
  )
}
