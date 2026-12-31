import { z } from 'zod'

/** API の返事の共通の包み（docs/API設計.md の2章） */
export const envelopeSchema = z.object({
  success: z.boolean(),
  data: z.unknown().optional(),
  error: z
    .object({
      code: z.string(),
      message: z.string(),
      fields: z.record(z.string(), z.string()).optional(),
    })
    .nullable()
    .optional(),
  meta: z.unknown().optional(),
})

/** 画面に出してよい、ユーザーの情報（メールアドレスとパスワードは返ってこない） */
export const userSchema = z.object({
  id: z.number(),
  handle: z.string(),
  displayName: z.string(),
  bio: z.string(),
  /** アイコンの住所（署名付き URL。15分で切れる）。ないときは人型のアイコンを出す（R-606） */
  iconUrl: z.string().nullish(),
  createdAt: z.string(),
})

export type User = z.infer<typeof userSchema>

/** 登録・ログイン・出し直しの返事。リフレッシュトークンは本文に入らない（Cookie で届く） */
export const authResponseSchema = z.object({
  user: userSchema,
  accessToken: z.string(),
  expiresAt: z.string(),
})

export type AuthResponse = z.infer<typeof authResponseSchema>
