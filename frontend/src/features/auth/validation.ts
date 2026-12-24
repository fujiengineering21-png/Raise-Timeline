import { z } from 'zod'
import {
  codePointLength,
  hasControlChars,
  hasVisibleChar,
  SPACE_CHARS,
  trimSpaces,
  utf8Bytes,
} from '../../lib/text'

/*
 * 新規登録・ログインの入力チェック（機能定義書 01 の5章）。
 * サーバー（SignupRequest・LoginRequest）と同じ決まりと同じ文にする。
 * 画面のチェックは、すぐ知らせるためのもの。本当の守りはサーバーのチェック。
 */

/** ユーザーIDに使えない言葉（住所の名前とぶつかるもの） */
export const RESERVED_HANDLES: readonly string[] = [
  'login',
  'signup',
  'search',
  'settings',
  'api',
  'admin',
  'posts',
  'users',
]

/** BCrypt が扱える長さ（バイト） */
const PASSWORD_MAX_BYTES = 72

/** 最初に当たった決まりの文を返す。問題がなければ null */
function firstIssue(schema: z.ZodType, value: string): string | null {
  const result = schema.safeParse(value)
  return result.success ? null : (result.error.issues[0]?.message ?? null)
}

/**
 * メールアドレスの形。途中に空白（SPACE_CHARS）とゼロ幅の空白など（\p{Cf}）があれば断る。
 * サーバーの TextRules.EMAIL_PATTERN と同じ決まり
 */
const EMAIL_SHAPE = new RegExp(
  `^[^@${SPACE_CHARS}\\p{Cf}]+@[^@.${SPACE_CHARS}\\p{Cf}]+(?:\\.[^@.${SPACE_CHARS}\\p{Cf}]+)+$`,
  'u',
)

const emailSchema = z
  .string()
  .min(1, 'メールアドレスを入れてください')
  .refine((v) => codePointLength(v) <= 254, 'メールアドレスは254文字以内にしてください')
  .refine((v) => EMAIL_SHAPE.test(v), 'メールアドレスの形が正しくありません')
  .refine((v) => !hasControlChars(v), 'メールアドレスに使えない文字が入っています')

const passwordSchema = z
  .string()
  .min(1, 'パスワードを入れてください')
  .refine((v) => {
    const length = codePointLength(v)
    return length >= 8 && length <= 64
  }, 'パスワードは8〜64文字にしてください')
  .refine(
    (v) => /[A-Za-z]/.test(v) && /[0-9]/.test(v),
    'パスワードには英字と数字を両方入れてください',
  )
  .refine(
    (v) => utf8Bytes(v) <= PASSWORD_MAX_BYTES,
    'パスワードが長すぎます。日本語などの文字を減らしてください',
  )

const handleSchema = z
  .string()
  .min(1, 'ユーザーIDを入れてください')
  .regex(/^[a-z0-9_]{3,15}$/, 'ユーザーIDは小文字の英字・数字・_ で3〜15文字にしてください')
  .refine((v) => !RESERVED_HANDLES.includes(v), 'このユーザーIDは使えません')

const displayNameSchema = z
  .string()
  .min(1, '表示名を入れてください')
  .refine((v) => codePointLength(v) <= 50, '表示名は50文字以内にしてください')
  .refine((v) => !hasControlChars(v), '表示名に使えない文字が入っています')
  .refine(hasVisibleChar, '表示名を入れてください')

/*
 * メールアドレスと表示名は、前後の空白（SPACE_CHARS）を取ってから確かめる。
 * 送るときも、取ったあとの値を送る（SignupPage・LoginPage）。サーバーも同じ取り方をする
 */
export function checkEmail(value: string): string | null {
  return firstIssue(emailSchema, trimSpaces(value))
}

export function checkPassword(value: string): string | null {
  return firstIssue(passwordSchema, value)
}

export function checkHandle(value: string): string | null {
  return firstIssue(handleSchema, value)
}

export function checkDisplayName(value: string): string | null {
  return firstIssue(displayNameSchema, trimSpaces(value))
}

/** ログインのメールアドレスは、空かどうかだけを見る（形はサーバーが確かめる） */
export function checkLoginEmail(value: string): string | null {
  return trimSpaces(value) ? null : 'メールアドレスを入れてください'
}

export function checkLoginPassword(value: string): string | null {
  return value ? null : 'パスワードを入れてください'
}

/**
 * ログインのあとに移る先。自分のサイトの中の住所だけを通す。
 * 「//evil.example」のような、ほかのサイトへ移る住所は「/」にする（オープンリダイレクトを防ぐ）
 *
 * ブラウザは住所を読むときにタブや改行を取りのぞくので、「/<タブ>/evil.example」は
 * 「//evil.example」（ほかのサイト）になる。そのまま React Router に渡すと例外で画面が真っ白になる。
 * だから、制御文字があれば断り、最後にブラウザと同じ読み方（URL）で、自分のサイトのままかを確かめる
 */
export function safeNext(raw: string | null): string {
  if (!raw || !raw.startsWith('/') || hasControlChars(raw)) {
    return '/'
  }
  const origin = window.location.origin
  let url: URL
  try {
    url = new URL(raw, origin)
  } catch {
    return '/'
  }
  if (url.origin !== origin) {
    return '/'
  }
  return url.pathname + url.search + url.hash
}
