let last = 0

/**
 * サーバーから読んだ回ごとに、違う番号を返す。
 * 読み直した値が前と同じでも、いいねのボタンが「新しく読んだ」と分かって、
 * 押したあとの見た目をサーバーの値にそろえ直せるようにする（2026-12-29 のレビュー L2）。
 * 一覧を書き換えただけ（setQueryData）では変わらない
 */
export function nextLoadStamp(): number {
  last += 1
  return last
}
