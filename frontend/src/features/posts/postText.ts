import { codePointLength, hasVisibleChar, trimSpaces } from '../../lib/text'

/** 本文の最大の字数（R-302） */
export const BODY_MAX = 280

/** 残りがこの字数以下になったら、字数の表示を黄色にする（R-302） */
export const BODY_WARN_REMAINING = 20

export const BODY_LENGTH_MESSAGE = '本文は1〜280字で入力してください'
export const BODY_CONTROL_MESSAGE = '本文に使えない文字が入っています'

/**
 * 本文を整える（機能定義書 03 の5章）。サーバーの PostText.normalize と同じ順で整える。
 * 1. 改行を LF にそろえる（CR LF・CR → LF）
 * 2. 前後の空白と改行を取る（NBSP・全角の空白もふくむ。lib/text の trimSpaces）
 * 3. 改行が4つ以上続いたら、3つにする
 */
export function normalizeBody(raw: string): string {
  return trimSpaces(raw.replace(/\r\n?/g, '\n')).replace(/\n{4,}/g, '\n\n\n')
}

/** 整えたあとの字数（コードポイントで数える。R-303） */
export function bodyLength(raw: string): number {
  return codePointLength(normalizeBody(raw))
}

/**
 * 改行とタブのほかの制御文字（NUL など）が入っているか。サーバーの NoControlChars と同じ範囲。
 * 自己紹介（features/profile/profileText.ts）でも使う
 */
export function hasForbiddenControlChars(value: string): boolean {
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0
    const isControl = code <= 0x1f || (code >= 0x7f && code <= 0x9f)
    if (isControl && char !== '\n' && char !== '\t') {
      return true
    }
  }
  return false
}

/**
 * 本文の問題。送れるときは null。
 * - 字数が1〜280字でない、または見えない文字だけ：BODY_LENGTH_MESSAGE
 * - 改行とタブのほかの制御文字がある：BODY_CONTROL_MESSAGE
 */
export function checkBody(raw: string): string | null {
  const body = normalizeBody(raw)
  const length = codePointLength(body)
  if (length < 1 || length > BODY_MAX) {
    return BODY_LENGTH_MESSAGE
  }
  if (hasForbiddenControlChars(body)) {
    return BODY_CONTROL_MESSAGE
  }
  if (!hasVisibleChar(body)) {
    return BODY_LENGTH_MESSAGE
  }
  return null
}
