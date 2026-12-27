interface SpinnerProps {
  /** 読み上げで伝える名前 */
  label?: string
}

/** くるくる回る読み込み中の印（続きの読み込み・最新の読み直し） */
export function Spinner({ label = '読み込み中' }: SpinnerProps) {
  return (
    <div
      role="status"
      aria-label={label}
      className="mx-auto my-5 size-7 animate-spin rounded-full border-[3px] border-notice border-t-primary"
    />
  )
}
