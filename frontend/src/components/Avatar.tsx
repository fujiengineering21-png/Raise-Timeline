/** 人型のアイコン（アイコンが未設定のとき。R-606。モックと同じ形） */
export const DEFAULT_ICON =
  'data:image/svg+xml;charset=utf-8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" fill="#cfd9de"/>' +
      '<circle cx="48" cy="38" r="17" fill="#fff"/><path d="M14 92c4-20 18-30 34-30s30 10 34 30z" fill="#fff"/></svg>',
  )

interface AvatarProps {
  /** アイコンの住所。プロフィールの回まで、いつも来ない */
  src?: string | null
}

/** 丸いアイコン（40px）。名前は横に文字で出すので、画像の説明は空にする */
export function Avatar({ src }: AvatarProps) {
  return (
    <img
      src={src ?? DEFAULT_ICON}
      alt=""
      width={40}
      height={40}
      className="block size-10 shrink-0 rounded-full bg-line-strong object-cover"
    />
  )
}
