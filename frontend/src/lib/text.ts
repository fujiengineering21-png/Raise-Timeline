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
