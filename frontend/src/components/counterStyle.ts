/** 残りの字数が、この数以下になったら黄色にする（投稿・プロフィールで同じ） */
export const COUNTER_WARN_AT = 20

/** 残りの字数の色：warnAt 字から黄色、0字を超えたら赤（R-302・06 の R-604） */
export function counterClass(left: number, warnAt: number = COUNTER_WARN_AT): string {
  if (left < 0) {
    return 'font-bold text-danger-ink'
  }
  if (left <= warnAt) {
    return 'font-bold text-warn-ink'
  }
  return 'text-muted'
}
