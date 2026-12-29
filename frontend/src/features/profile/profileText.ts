import { codePointLength, hasControlChars, hasVisibleChar, trimSpaces } from '../../lib/text'
import { bodyLength, hasForbiddenControlChars, normalizeBody } from '../posts/postText'

/** 表示名の最大の字数（06 の5章） */
export const NAME_MAX = 50

/** 自己紹介の最大の字数（06 の5章） */
export const BIO_MAX = 160

export const NAME_LENGTH_MESSAGE = '表示名は1〜50字で入力してください'
export const NAME_CONTROL_MESSAGE = '表示名に使えない文字が入っています'
export const BIO_LENGTH_MESSAGE = '自己紹介は160字以内で入力してください'
export const BIO_CONTROL_MESSAGE = '自己紹介に使えない文字が入っています'

/** 表示名を整える（前後の空白を取る）。サーバーの ProfileRequest と同じ */
export function normalizeName(raw: string): string {
  return trimSpaces(raw)
}

/** 自己紹介を整える。投稿の本文と同じ（改行をそろえ、前後の空白を取り、改行は続けて3つまで） */
export function normalizeBio(raw: string): string {
  return normalizeBody(raw)
}

/** 表示名の残りの字数（整えたあとの字数で数える） */
export function nameLeft(raw: string): number {
  return NAME_MAX - codePointLength(normalizeName(raw))
}

/** 自己紹介の残りの字数 */
export function bioLeft(raw: string): number {
  return BIO_MAX - bodyLength(raw)
}

/**
 * 表示名の問題。保存できるときは null。
 * - 空・空白だけ・51字以上：NAME_LENGTH_MESSAGE
 * - 制御文字がある：NAME_CONTROL_MESSAGE
 */
export function checkName(raw: string): string | null {
  const name = normalizeName(raw)
  const length = codePointLength(name)
  if (length < 1 || length > NAME_MAX) {
    return NAME_LENGTH_MESSAGE
  }
  if (hasControlChars(name)) {
    return NAME_CONTROL_MESSAGE
  }
  if (!hasVisibleChar(name)) {
    return NAME_LENGTH_MESSAGE
  }
  return null
}

/**
 * 自己紹介の問題。保存できるときは null。空でもよい。
 * - 161字以上：BIO_LENGTH_MESSAGE
 * - 改行とタブのほかの制御文字がある：BIO_CONTROL_MESSAGE
 */
export function checkBio(raw: string): string | null {
  const bio = normalizeBio(raw)
  if (codePointLength(bio) > BIO_MAX) {
    return BIO_LENGTH_MESSAGE
  }
  if (hasForbiddenControlChars(bio)) {
    return BIO_CONTROL_MESSAGE
  }
  return null
}

/** 「2026年12月から利用」（日本時間の年と月） */
export function formatJoined(iso: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: 'numeric',
  }).formatToParts(new Date(iso))
  const year = parts.find((part) => part.type === 'year')?.value ?? ''
  const month = parts.find((part) => part.type === 'month')?.value ?? ''
  return `${year}年${month}月から利用`
}
