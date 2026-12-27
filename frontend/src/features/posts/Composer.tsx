import { useImperativeHandle, useRef, useState, type KeyboardEvent, type Ref } from 'react'
import { ApiError, isConnectionOrServerFailure } from '../../api/client'
import { Avatar } from '../../components/Avatar'
import { BUTTON_OUTLINE, BUTTON_PRIMARY } from '../../components/buttonStyles'
import {
  BODY_CONTROL_MESSAGE,
  BODY_MAX,
  BODY_WARN_REMAINING,
  bodyLength,
  checkBody,
  normalizeBody,
} from './postText'

/** 親から使う操作（入力欄へ移る・変えたかを聞く） */
export interface ComposerHandle {
  focus: () => void
  isDirty: () => boolean
}

interface ComposerProps {
  ref?: Ref<ComposerHandle>
  /** 欄の中に薄く出す文。読み上げの名前にも使う */
  placeholder: string
  submitLabel: string
  /** 通信の失敗・サーバーの不具合のときの文（03 の6章） */
  failText: string
  /** 送る。整えた本文を渡す。失敗したら throw する（入力は残る）。送っている間は、欄とキャンセルを止める */
  onSubmit: (body: string) => Promise<void>
  /** 最初に入れておく本文（編集のとき） */
  initialBody?: string
  /** 何か変えるまで送れなくする（編集のとき。S-05） */
  requireChange?: boolean
  /** 左に自分のアイコンを出す（S-03） */
  showAvatar?: boolean
  /** 「キャンセル」ボタンを出す（S-05） */
  onCancel?: () => void
}

/** 残りの字数の色（R-302）：20字から黄色、0字を超えたら赤 */
function counterClass(left: number): string {
  if (left < 0) {
    return 'font-bold text-danger'
  }
  if (left <= BODY_WARN_REMAINING) {
    return 'font-bold text-[#c98a00]'
  }
  return 'text-muted'
}

/** 失敗したときに欄の下に出す文 */
function failureMessage(error: unknown, failText: string): string {
  if (!(error instanceof ApiError) || isConnectionOrServerFailure(error)) {
    return failText
  }
  return error.fields.body ?? error.message
}

/**
 * 投稿の入力欄（S-03 の上・S-05 で共通。モックの parts.js の composer）。
 * - 字数が合わない・送っている間は、ボタンを押せない（R-302・二重の投稿を防ぐ）
 * - Cmd / Ctrl ＋ Enter でも送れる
 * - 画像のボタンは、画像の回に足す（R-304）
 */
export function Composer({
  ref,
  placeholder,
  submitLabel,
  failText,
  onSubmit,
  initialBody = '',
  requireChange = false,
  showAvatar = false,
  onCancel,
}: ComposerProps) {
  const [value, setValue] = useState(initialBody)
  const [sending, setSending] = useState(false)
  const [serverError, setServerError] = useState<string | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  // 変えたかは、整えたあとの本文で比べる。前後の空白や改行を足しただけでは、
  // 保存される本文が同じなので、変えたことにしない（画面設計 3.6。2026-12-27 の点検 K）
  const changed = normalizeBody(value) !== normalizeBody(initialBody)

  useImperativeHandle(
    ref,
    () => ({
      focus: () => textareaRef.current?.focus(),
      isDirty: () => changed,
    }),
    [changed],
  )

  const left = BODY_MAX - bodyLength(value)
  const problem = checkBody(value)
  const canSubmit = !sending && problem === null && (!requireChange || changed)
  // 字数の問題は、色とボタンで知らせる。使えない文字は、気づけるように文で出す
  const message = serverError ?? (problem === BODY_CONTROL_MESSAGE ? problem : null)

  const send = () => {
    if (!canSubmit) {
      return
    }
    setSending(true)
    setServerError(null)
    onSubmit(normalizeBody(value)).then(
      () => {
        setSending(false)
        if (!requireChange) {
          // 投稿したら、入力欄を空にする（R-306）
          setValue('')
        }
      },
      (error: unknown) => {
        setSending(false)
        setServerError(failureMessage(error, failText))
      },
    )
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (
      event.key === 'Enter' &&
      (event.metaKey || event.ctrlKey) &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault()
      send()
    }
  }

  return (
    <div className="flex gap-3 px-4 py-3">
      {showAvatar && <Avatar />}
      <div className="min-w-0 flex-1">
        <textarea
          ref={textareaRef}
          value={value}
          placeholder={placeholder}
          aria-label={placeholder}
          aria-invalid={message !== null || left < 0}
          // 送っている間は変えられなくする。送れたら欄を空にするので、その間に打った文が消えるため（点検 F）
          readOnly={sending}
          rows={3}
          className="block min-h-[52px] w-full resize-y border-none py-2 text-[19px] outline-none"
          onChange={(event) => {
            setValue(event.target.value)
            setServerError(null)
          }}
          onKeyDown={handleKeyDown}
        />
        {message && (
          <p className="mt-1 mb-0 text-sm text-danger" role="alert">
            {message}
          </p>
        )}
        <div className="flex items-center gap-2.5 border-t border-line pt-2">
          <span className="flex-1" />
          <span className={`min-w-[2.5em] text-right text-[13px] ${counterClass(left)}`}>
            <span className="sr-only">残りの字数 </span>
            {left}
          </span>
          {onCancel && (
            <button type="button" className={BUTTON_OUTLINE} disabled={sending} onClick={onCancel}>
              キャンセル
            </button>
          )}
          <button type="button" className={BUTTON_PRIMARY} disabled={!canSubmit} onClick={send}>
            {submitLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
