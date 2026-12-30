import { codePointLength, trimSpaces } from '../../lib/text'

/** 言葉の長さの上限（見た目の1字で数える） */
export const SEARCH_WORD_MAX = 50

/** 長すぎるときの文（08 の6章）。入力欄の下に出す */
export const SEARCH_WORD_TOO_LONG = '50字以内で入力してください'

/**
 * 前後の空白を取り、先頭の @ を1つ取る（R-804・08 の5章）。
 * サーバーの SearchWord.normalize と同じ決まり（ずれると、画面で通ってサーバーで断られる）
 */
export function normalizeSearchWord(raw: string): string {
  const trimmed = trimSpaces(raw)
  return trimmed.startsWith('@') ? trimmed.slice(1) : trimmed
}

/** 整えたあとで51字以上なら、エラーの文。50字までなら null */
export function searchWordError(raw: string): string | null {
  return codePointLength(normalizeSearchWord(raw)) > SEARCH_WORD_MAX ? SEARCH_WORD_TOO_LONG : null
}
