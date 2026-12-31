import { useRef, type ChangeEvent } from 'react'
import { Avatar } from '../../components/Avatar'
import { BUTTON_OUTLINE } from '../../components/buttonStyles'
import { IMAGE_ACCEPT } from '../../lib/imageFile'

interface IconFieldProps {
  /** 出すアイコン（今のアイコンか、選んだ画像の仮の住所）。外したら null（人型のアイコン） */
  src: string | null
  /** 読んでいる間・確かめている間・保存を送っている間は、押せない */
  disabled: boolean
  /** ファイルの欄の onChange（usePickedImage の choose） */
  onChoose: (event: ChangeEvent<HTMLInputElement>) => void
  /** 「外す」を押した */
  onRemove: () => void
}

/**
 * アイコンの欄（06 の R-604・R-606。見本の .icon-edit）。
 * - 選んだ画像は、丸く切り取った見た目で出す（真ん中を正方形に切るのは、保存するときにサーバーが行う）
 * - 「外す」は、アイコンがあるときだけ押せる。外すと人型のアイコンに戻る
 */
export function IconField({ src, disabled, onChoose, onRemove }: IconFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  return (
    <>
      <div className="flex items-center gap-4">
        <Avatar src={src} size="xl" bordered />
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={BUTTON_OUTLINE}
            disabled={disabled}
            onClick={() => inputRef.current?.click()}
          >
            画像を変える
          </button>
          <button
            type="button"
            className={BUTTON_OUTLINE}
            disabled={disabled || src === null}
            onClick={onRemove}
          >
            外す
          </button>
        </div>
        <input
          ref={inputRef}
          type="file"
          accept={IMAGE_ACCEPT}
          hidden
          tabIndex={-1}
          aria-hidden="true"
          data-testid="image-input"
          onChange={onChoose}
        />
      </div>
      <p className="mt-[13px] mb-0 text-[13px] text-muted">
        画像は JPEG・PNG・WebP、5MBまで。真ん中を正方形に切り取ります
      </p>
    </>
  )
}
