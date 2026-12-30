import { BUTTON_OUTLINE } from './buttonStyles'

/**
 * 「ユーザーを探す」（S-10 へのリンク）。ユーザー検索は、あとの回で作る。
 * それまでは、押せない見た目にする（2026-12-29 に決めた）
 */
export function SearchUsersPlaceholder() {
  return (
    <span
      role="link"
      aria-disabled="true"
      title="ユーザーを探す（これから作ります）"
      className={`${BUTTON_OUTLINE} cursor-default opacity-50`}
    >
      ユーザーを探す
    </span>
  )
}
