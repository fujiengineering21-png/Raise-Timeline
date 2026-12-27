import { useRef } from 'react'
import { BUTTON_DANGER, BUTTON_DARK, BUTTON_OUTLINE } from './buttonStyles'
import { Modal } from './Modal'

interface ConfirmDialogProps {
  /** 聞く文（例：「この投稿を削除しますか？元に戻せません」） */
  message: string
  /** 進めるボタンの文（例：「削除する」） */
  okLabel: string
  /** 進めるボタンを赤にする（消すとき） */
  danger?: boolean
  onConfirm: () => void
  onCancel: () => void
}

/**
 * 確認のダイアログ（S-06。画面設計 3.7）。
 * 最初は「キャンセル」に選択を置く（うっかり進めるのを防ぐ）。Esc は「キャンセル」と同じ
 */
export function ConfirmDialog({
  message,
  okLabel,
  danger = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const cancelRef = useRef<HTMLButtonElement>(null)
  return (
    <Modal
      label={message}
      role="alertdialog"
      onRequestClose={onCancel}
      initialFocusRef={cancelRef}
      className="mx-4 mt-[20vh] max-w-[320px] rounded-2xl p-6"
    >
      <p className="mt-0 mb-5 text-[17px] font-bold">{message}</p>
      <div className="flex flex-col-reverse gap-2.5">
        <button
          ref={cancelRef}
          type="button"
          className={`${BUTTON_OUTLINE} min-h-11`}
          onClick={onCancel}
        >
          キャンセル
        </button>
        <button
          type="button"
          className={`${danger ? BUTTON_DANGER : BUTTON_DARK} min-h-11`}
          onClick={onConfirm}
        >
          {okLabel}
        </button>
      </div>
    </Modal>
  )
}
