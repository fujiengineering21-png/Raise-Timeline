/** ユーザー検索（S-10）の住所 */
export const SEARCH_PATH = '/search'

/** 言葉 word の検索結果の住所（R-808）。言葉が空なら、最初の画面 */
export function searchResultPath(word: string): string {
  return word ? `${SEARCH_PATH}?${new URLSearchParams({ q: word }).toString()}` : SEARCH_PATH
}
