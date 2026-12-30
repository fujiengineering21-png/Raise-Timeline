/**
 * ボタンの見た目（モックの .btn と同じ）。どの画面でも同じ形にする。
 * 枠の色は、それぞれのボタンで1つだけ決める。
 * ここにも色を置くと、CSS の並び順で片方が負けて、枠が消える
 */
const BUTTON_BASE =
  'inline-flex min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-full border px-4 font-bold whitespace-nowrap disabled:cursor-default disabled:opacity-50'

/** 青い、いちばん大事なボタン（投稿する・保存） */
export const BUTTON_PRIMARY = `${BUTTON_BASE} border-transparent bg-primary text-white enabled:hover:bg-primary-dark`

/** 黒いボタン */
export const BUTTON_DARK = `${BUTTON_BASE} border-transparent bg-ink text-white enabled:hover:bg-[#272c30]`

/** 白い、枠だけのボタン（キャンセル・もう一度読み込む） */
export const BUTTON_OUTLINE = `${BUTTON_BASE} border-line-strong bg-white text-ink enabled:hover:bg-hover`

/**
 * 枠だけの、赤い文字のボタン（フォロー中にマウスを置いたときの「フォローをやめる」。R-701）。
 * BUTTON_OUTLINE に赤の色を足すと、色の決まりがぶつかって黒のままになるので、別に持つ
 */
export const BUTTON_UNFOLLOW = `${BUTTON_BASE} border-[#fdc9ce] bg-[#fff4f5] text-danger-ink`

/** 赤いボタン（削除する・捨てる） */
export const BUTTON_DANGER = `${BUTTON_BASE} border-transparent bg-danger text-white enabled:hover:bg-[#dc1e29]`

/** 丸いアイコンだけのボタン（…・×・ログアウト） */
export const ICON_BUTTON =
  'inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full border-none bg-transparent text-muted enabled:hover:bg-notice enabled:hover:text-primary disabled:cursor-default disabled:opacity-40'
