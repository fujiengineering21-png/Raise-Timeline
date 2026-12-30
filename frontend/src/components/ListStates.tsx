import { BUTTON_OUTLINE } from './buttonStyles'

interface SkeletonsProps {
  /** 灰色の形の数 */
  count?: number
}

/** 最初の読み込み中（灰色の形。画面設計 3.1） */
export function Skeletons({ count = 3 }: SkeletonsProps) {
  return (
    <div role="status" aria-label="読み込み中">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="mx-4 my-3 h-24 animate-pulse rounded-xl bg-line" />
      ))}
    </div>
  )
}

interface ListMessageProps {
  text: string
  /** あれば、読み直すボタンを出す */
  onRetry?: () => void
  /** 読み直すボタンの文。ふだんは「もう一度読み込む」（検索は「もう一度検索する」） */
  retryLabel?: string
}

/** 一覧の案内（空・失敗・終わり）。失敗のときは、読み直すボタンも出す */
export function ListMessage({ text, onRetry, retryLabel = 'もう一度読み込む' }: ListMessageProps) {
  return (
    <div className="px-4 py-8 text-center text-muted">
      <p className="mt-0 mb-3">{text}</p>
      {onRetry && (
        <button type="button" className={BUTTON_OUTLINE} onClick={onRetry}>
          {retryLabel}
        </button>
      )}
    </div>
  )
}
