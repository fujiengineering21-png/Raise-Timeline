import { z } from 'zod'
import { request, UPLOAD_TIMEOUT_MS } from '../../api/client'
import { userSchema, type User } from '../../api/schemas'
import { imageForm, KEEP_IMAGE, type ImageChange } from '../../lib/imageFile'
import { timelinePageSchema, type TimelinePage } from '../posts/postApi'

/** 住所に入れる ID。ID は英小文字・数字・_ だけだが、念のため包む */
function userPath(handle: string): string {
  return `/api/users/${encodeURIComponent(handle)}`
}

/** プロフィールの人（06 の R-601） */
export const profileUserSchema = z.object({
  id: z.number(),
  handle: z.string(),
  displayName: z.string(),
  bio: z.string(),
  /** アイコンの住所（署名付き URL。15分で切れる）。ないときは人型のアイコンを出す（R-606） */
  iconUrl: z.string().nullish(),
  /** 登録した時刻（「2026年12月から利用」） */
  createdAt: z.string(),
})

/** プロフィール（GET /api/users/{handle}） */
export const profileSchema = z.object({
  user: profileUserSchema,
  /** 自分のプロフィールか。自分なら「プロフィールを編集」、ほかの人ならフォローのボタン */
  isMe: z.boolean(),
  /** 見ている人が、この人をフォローしているか */
  isFollowing: z.boolean(),
  followingCount: z.number(),
  followerCount: z.number(),
  postCount: z.number(),
})

export type Profile = z.infer<typeof profileSchema>

/** プロフィールを読む。いない人は 404「このユーザーは見つかりません」 */
export function fetchProfile(handle: string): Promise<Profile> {
  return request(userPath(handle), profileSchema, { auth: true })
}

/** その人の投稿を、新しい順に20件読む（R-602）。cursor より古い投稿を返す */
export function fetchUserPosts(handle: string, cursor: number | null): Promise<TimelinePage> {
  const query = cursor === null ? '' : `?cursor=${cursor}`
  return request(`${userPath(handle)}/posts${query}`, timelinePageSchema, { auth: true })
}

export interface ProfileInput {
  displayName: string
  bio: string
}

/**
 * 自分のプロフィールを直す（PUT /api/users/me）。直したあとの自分の情報が返る。
 * アイコンを変えないときは JSON。変える・外すときは multipart/form-data で送る（R-604・R-606）
 */
export function updateProfile(input: ProfileInput, icon: ImageChange = KEEP_IMAGE): Promise<User> {
  if (icon.type === 'keep') {
    return request('/api/users/me', userSchema, { method: 'PUT', body: input, auth: true })
  }
  return request('/api/users/me', userSchema, {
    method: 'PUT',
    body: imageForm({ displayName: input.displayName, bio: input.bio }, icon, 'icon', 'removeIcon'),
    auth: true,
    timeoutMs: icon.type === 'replace' ? UPLOAD_TIMEOUT_MS : undefined,
  })
}

/** フォローする・やめるのあとの、サーバーの値（07 の5章） */
const followResultSchema = z.object({ following: z.boolean(), followerCount: z.number() })

export type FollowResult = z.infer<typeof followResultSchema>

/** フォローする（POST /api/users/{handle}/follow）。もうフォロー中でも、エラーにならない */
export function followUser(handle: string): Promise<FollowResult> {
  return request(`${userPath(handle)}/follow`, followResultSchema, { method: 'POST', auth: true })
}

/** フォローをやめる（DELETE /api/users/{handle}/follow）。まだでも、エラーにならない */
export function unfollowUser(handle: string): Promise<FollowResult> {
  return request(`${userPath(handle)}/follow`, followResultSchema, {
    method: 'DELETE',
    auth: true,
  })
}

/** 一覧の種類：その人がフォロー中の人（following）・その人のフォロワー（followers） */
export type FollowKind = 'following' | 'followers'

/** フォローの一覧の1行（R-709） */
export const followRowSchema = z.object({
  user: profileUserSchema.omit({ createdAt: true }),
  /** 見ている人自身か。自分の行には、フォローのボタンを出さない（R-703） */
  isMe: z.boolean(),
  isFollowing: z.boolean(),
})

export type FollowRow = z.infer<typeof followRowSchema>

const followPageSchema = z.object({
  items: z.array(followRowSchema),
  /** 続きを読むときに送る番号。もう続きがなければ null */
  nextCursor: z.number().nullable(),
})

export type FollowPage = z.infer<typeof followPageSchema>

/** フォロー中・フォロワーを、新しくフォローした順に20人読む */
export function fetchFollowList(
  handle: string,
  kind: FollowKind,
  cursor: number | null,
): Promise<FollowPage> {
  const query = cursor === null ? '' : `?cursor=${cursor}`
  return request(`${userPath(handle)}/${kind}${query}`, followPageSchema, { auth: true })
}
