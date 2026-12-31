import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
  type Ref,
} from 'react'
import { ApiError, isConnectionOrServerFailure } from '../../api/client'
import { Avatar } from '../../components/Avatar'
import {
  BUTTON_OUTLINE,
  BUTTON_PRIMARY,
  ICON_BUTTON_ON_IMAGE,
  ICON_BUTTON_PRIMARY,
} from '../../components/buttonStyles'
import { counterClass } from '../../components/counterStyle'
import { Icon } from '../../components/icons'
import { useToast } from '../../components/useToast'
import { checkImageFile, IMAGE_ACCEPT, KEEP_IMAGE, type ImageChange } from '../../lib/imageFile'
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
  /**
   * 送る。整えた本文と、画像をどうするかを渡す。失敗したら throw する（本文と画像は残る）。
   * 送っている間は、欄とキャンセルを止める
   */
  onSubmit: (body: string, image: ImageChange) => Promise<void>
  /** 最初に入れておく本文（編集のとき） */
  initialBody?: string
  /** 画像を1枚付けられるようにする（投稿と編集。R-304・R-307。コメントには付けない） */
  withImage?: boolean
  /** 最初に出しておく画像（編集のとき。今の投稿の画像） */
  initialImageUrl?: string | null
  /** 何か変えるまで送れなくする（編集のとき。S-05） */
  requireChange?: boolean
  /** 左に自分のアイコンを出す（S-03） */
  showAvatar?: boolean
  /** 「キャンセル」ボタンを出す（S-05） */
  onCancel?: () => void
}

/** 選んだ画像と、見本に出すための仮の住所（object URL） */
interface PickedImage {
  file: File
  url: string
}

/** 画像を保存できなかった（S3 の不具合など。503）。03 の6章の文を、そのまま出す */
const IMAGE_SAVE_FAILED = 'IMAGE_SAVE_FAILED'

/** 失敗したときに欄の下に出す文 */
function failureMessage(error: unknown, failText: string): string {
  if (error instanceof ApiError && error.code === IMAGE_SAVE_FAILED) {
    return error.message
  }
  if (!(error instanceof ApiError) || isConnectionOrServerFailure(error)) {
    return failText
  }
  return error.fields.body ?? error.message
}

/**
 * 投稿の入力欄（S-03 の上・S-05 で共通。モックの parts.js の composer）。
 * - 字数が合わない・送っている間は、ボタンを押せない（R-302・二重の投稿を防ぐ）
 * - Cmd / Ctrl ＋ Enter でも送れる
 * - 画像は1枚まで。選んだ時点で形式・大きさを確かめ、だめならお知らせで出す（R-304・R-305）
 * - 画像を出している間は、画像のボタンを押せない。選び直すときは「×」で外してから（AC-305）
 */
export function Composer({
  ref,
  placeholder,
  submitLabel,
  failText,
  onSubmit,
  initialBody = '',
  withImage = false,
  initialImageUrl = null,
  requireChange = false,
  showAvatar = false,
  onCancel,
}: ComposerProps) {
  const showToast = useToast()
  const [value, setValue] = useState(initialBody)
  const [picked, setPicked] = useState<PickedImage | null>(null)
  // 最初の画像を「×」で外したか（編集のとき）
  const [removedInitial, setRemovedInitial] = useState(false)
  const [checkingImage, setCheckingImage] = useState(false)
  const [sending, setSending] = useState(false)
  const [serverError, setServerError] = useState<string | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  // 選び直した・外した・送れた・閉じたときに、前の仮の住所を片付ける
  useEffect(() => {
    if (!picked) {
      return
    }
    return () => URL.revokeObjectURL(picked.url)
  }, [picked])

  const shownImage = picked?.url ?? (removedInitial ? null : initialImageUrl)
  const imageChange: ImageChange = picked
    ? { type: 'replace', file: picked.file }
    : removedInitial && initialImageUrl
      ? { type: 'remove' }
      : KEEP_IMAGE

  // 変えたかは、整えたあとの本文で比べる。前後の空白や改行を足しただけでは、
  // 保存される本文が同じなので、変えたことにしない（画面設計 3.6。2026-12-27 の点検 K）
  const changed = normalizeBody(value) !== normalizeBody(initialBody) || imageChange.type !== 'keep'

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
  const canSubmit = !sending && !checkingImage && problem === null && (!requireChange || changed)
  // 字数の問題は、色とボタンで知らせる。使えない文字は、気づけるように文で出す
  const message = serverError ?? (problem === BODY_CONTROL_MESSAGE ? problem : null)

  const clearImage = () => {
    setPicked(null)
    setRemovedInitial(false)
  }

  const send = () => {
    if (!canSubmit) {
      return
    }
    setSending(true)
    setServerError(null)
    onSubmit(normalizeBody(value), imageChange).then(
      () => {
        setSending(false)
        if (!requireChange) {
          // 投稿したら、本文と画像を空にする（R-306）
          setValue('')
          clearImage()
        }
      },
      (error: unknown) => {
        setSending(false)
        setServerError(failureMessage(error, failText))
      },
    )
  }

  const chooseImage = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    // 同じファイルをもう一度選んでも、選んだことが分かるように空に戻す
    event.target.value = ''
    if (!file) {
      return
    }
    setCheckingImage(true)
    const imageProblem = await checkImageFile(file, 'post')
    if (!mountedRef.current) {
      return
    }
    setCheckingImage(false)
    if (imageProblem) {
      showToast(imageProblem)
      return
    }
    setPicked({ file, url: URL.createObjectURL(file) })
    setServerError(null)
  }

  const removeImage = () => {
    setPicked(null)
    setRemovedInitial(true)
    setServerError(null)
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
        {shownImage && (
          <div className="relative mt-1 mb-2 inline-block">
            <img
              src={shownImage}
              alt="選んだ画像"
              className="block max-h-[260px] max-w-full rounded-2xl"
            />
            <button
              type="button"
              aria-label="画像を外す"
              disabled={sending}
              className={`${ICON_BUTTON_ON_IMAGE} absolute top-1.5 left-1.5`}
              onClick={removeImage}
            >
              <Icon name="close" />
            </button>
          </div>
        )}
        {message && (
          <p className="mt-1 mb-0 text-sm text-danger-ink" role="alert">
            {message}
          </p>
        )}
        <div className="flex items-center gap-2.5 border-t border-line pt-2">
          {withImage && (
            <>
              <button
                type="button"
                aria-label="画像を選ぶ"
                // 1枚まで（AC-305）。確かめている間・送っている間も押せない
                disabled={sending || checkingImage || shownImage !== null}
                className={ICON_BUTTON_PRIMARY}
                onClick={() => fileInputRef.current?.click()}
              >
                <Icon name="image" />
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept={IMAGE_ACCEPT}
                hidden
                tabIndex={-1}
                aria-hidden="true"
                data-testid="image-input"
                onChange={(event) => void chooseImage(event)}
              />
            </>
          )}
          <span className="flex-1" />
          <span
            className={`min-w-[2.5em] text-right text-[13px] ${counterClass(left, BODY_WARN_REMAINING)}`}
          >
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
