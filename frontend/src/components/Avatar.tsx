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
  xl: 'size-[88px] border-4 border-white sm:size-[120px]',
}

const SIZE_PX: Record<AvatarSize, number> = { md: 40, xl: 120 }

interface AvatarProps {
  /** アイコンの住所。アイコン画像の回まで、いつも来ない（人型のアイコンを出す） */
  src?: string | null
  size?: AvatarSize
}

/** 丸いアイコン。名前は横に文字で出すので、画像の説明は空にする */
export function Avatar({ src, size = 'md' }: AvatarProps) {
  return (
    <img
      src={src ?? DEFAULT_ICON}
      alt=""
      width={SIZE_PX[size]}
      height={SIZE_PX[size]}
      className={`block shrink-0 rounded-full bg-line-strong object-cover ${SIZE_CLASS[size]}`}
    />
  )
}
