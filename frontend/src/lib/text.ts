/** 字数を、見た目の1字（コードポイント）で数える。絵文字の 😀 も1字 */
export function codePointLength(value: string): number {
  return Array.from(value).length
}

/** UTF-8 にしたときのバイト数。日本語は1字で3バイト */
export function utf8Bytes(value: string): number {
  return new TextEncoder().encode(value).length
}

/** 制御文字（NUL・改行・タブなど）が入っているか。サーバーの Character.isISOControl と同じ範囲 */
export function hasControlChars(value: string): boolean {
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0
    if (code <= 0x1f || (code >= 0x7f && code <= 0x9f)) {
      return true
    }
  }
  return false
}

/** 見た目に何も出ないのに「文字」の扱いの字（ハングルの埋め字・点字の空白） */
const BLANK_LOOKING = /[\u115f\u1160\u3164\uffa0\u2800]/gu

/** 空白・ゼロ幅の文字・制御文字・埋め字のほかに、見える字が1つでもあるか */
export function hasVisibleChar(value: string): boolean {
  return value.replace(BLANK_LOOKING, '').replace(/[\s\p{Z}\p{Cc}\p{Cf}]/gu, '').length > 0
}

/**
 * 前後から取る「空白」の文字（正規表現の [ ] の中身）。
 * サーバーの TextRules.SPACE_CHARS と一字も違わないようにする。
 * 画面とサーバーで取り方がずれると、画面では通ったのにサーバーで断られたり、
 * 後ろに NBSP の付いたアドレスが、見た目が同じ別のアドレスとして登録されたりするため。
 * 中身：タブ・改行などの空白、半角の空白、NEL、NBSP、いろいろな幅の空白、
 * 行と段落の区切り、全角の空白、BOM
 */
export const SPACE_CHARS =
  '\\t\\n\\x0B\\f\\r \\x85\\xA0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000\\uFEFF'

const SPACE_CHAR = new RegExp(`^[${SPACE_CHARS}]$`, 'u')

/**
 * 前後の空白（SPACE_CHARS）を取り除く。途中の空白はそのまま残す。
 * 正規表現の /^\s+|\s+$/ は、長い空白で遅くなることがあるので、1字ずつ見る
 */
export function trimSpaces(value: string): string {
  let start = 0
  let end = value.length
  while (start < end && SPACE_CHAR.test(value.charAt(start))) {
    start += 1
  }
  while (end > start && SPACE_CHAR.test(value.charAt(end - 1))) {
    end -= 1
  }
  return value.slice(start, end)
}
