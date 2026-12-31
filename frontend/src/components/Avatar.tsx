import { useState } from 'react'
import { useImageErrorRefresh } from '../lib/imageRefresh'

/** 人型のアイコン（アイコンが未設定のとき。R-606。モックと同じ形） */
export const DEFAULT_ICON =
  'data:image/svg+xml;charset=utf-8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" fill="#cfd9de"/>' +
      '<circle cx="48" cy="38" r="17" fill="#fff"/><path d="M14 92c4-20 18-30 34-30s30 10 34 30z" fill="#fff"/></svg>',
  )

/** 大きさ。md は一覧（40px）、xl はプロフィール（120px。スマホの幅では 88px。モックと同じ） */
export type AvatarSize = 'md' | 'xl'

const SIZE_CLASS: Record<AvatarSize, string> = {
  md: 'size-10',
  xl: 'size-[88px] sm:size-[120px]',
}

/** 大きいアイコンの枠。ふだんは白い太い枠、編集の画面では細い線（見本の .icon-edit .avatar-xl） */
function borderClass(size: AvatarSize, bordered: boolean): string {
  if (size !== 'xl') {
    return ''
  }
  return bordered ? 'border border-line' : 'border-4 border-white'
}

const SIZE_PX: Record<AvatarSize, number> = { md: 40, xl: 120 }

interface AvatarProps {
  /** アイコンの住所（署名付き URL か、選んだ画像の仮の住所）。ないときは人型のアイコンを出す（R-606） */
  src?: string | null
  size?: AvatarSize
  /** 細い線の枠にする（プロフィールの編集。見本の .icon-edit） */
  bordered?: boolean
}

/**
 * 丸いアイコン。名前は横に文字で出すので、画像の説明は空にする。
 * 読めなかったら（住所の期限切れなど）、人型のアイコンにして、住所を読み直してもらう（1分に1回まで）
 */
export function Avatar({ src, size = 'md', bordered = false }: AvatarProps) {
  const refresh = useImageErrorRefresh()
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const shown = src && src !== failedSrc ? src : DEFAULT_ICON
  return (
    <img
      src={shown}
      alt=""
      width={SIZE_PX[size]}
      height={SIZE_PX[size]}
      className={`block shrink-0 rounded-full bg-line-strong object-cover ${SIZE_CLASS[size]} ${borderClass(size, bordered)}`}
      onError={() => {
        if (shown === DEFAULT_ICON) {
          return
        }
        setFailedSrc(shown)
        refresh()
      }}
    />
  )
}
