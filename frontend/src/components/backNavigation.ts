import type { Location } from 'react-router'

/**
 * 1つ前に、このアプリの画面があるか（「戻る」で前の画面へ戻ってよいか）。
 *
 * ブラウザでは、React Router が履歴に「アプリの中で何番目の画面か」（idx）を入れる。
 * 住所を直接開いた画面は 0 番で、住所を置き換えて（replace）移っても 0 番のまま。
 * location.key だけを見ると、置き換えたあとに「前がある」と間違え、アプリの外へ出てしまう
 * （一覧のタブを替えたあと・直接開いた編集で保存したあと。点検の L4・M2）。
 *
 * 番号がないとき（テストのメモリの履歴）は、location.key で見分ける。
 */
export function canGoBackInApp(location: Location): boolean {
  const state: unknown = window.history.state
  if (
    state !== null &&
    typeof state === 'object' &&
    'idx' in state &&
    typeof state.idx === 'number'
  ) {
    return state.idx > 0
  }
  return location.key !== 'default'
}
