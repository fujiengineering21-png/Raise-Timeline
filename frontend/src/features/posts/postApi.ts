import { z } from 'zod'
import { request } from '../../api/client'

/** タイムラインのタブ（機能定義書 02 の5章）。サーバーへは、この名前のまま送る */
export type TimelineTab = 'all' | 'following'

/** 投稿した人・コメントした人（画面に出してよいものだけ） */
export const authorSchema = z.object({
  id: z.number(),
  handle: z.string(),
  displayName: z.string(),
  /** アイコンの住所。まだ作っていない（プロフィールの回）。ないときは人型のアイコンを出す */
  iconUrl: z.string().nullish(),
})

/** 投稿1件（docs/API設計.md） */
export const postSchema = z.object({
  id: z.number(),
  author: authorSchema,
  body: z.string(),
  /** 画像の住所。画像の回まで、いつも来ない */
  imageUrl: z.string().nullish(),
  likeCount: z.number(),
  commentCount: z.number(),
  likedByMe: z.boolean(),
  /** 自分の投稿か。自分のときだけ「…」メニューを出す（R-312） */
  mine: z.boolean(),
  createdAt: z.string(),
  /** 編集した時間。編集していなければ来ない（R-308） */
  editedAt: z.string().nullish(),
})

export type Post = z.infer<typeof postSchema>

export const timelinePageSchema = z.object({
  items: z.array(postSchema),
  /** 続きを読むときに送る番号。もう続きがなければ null */
  nextCursor: z.number().nullable(),
})

export type TimelinePage = z.infer<typeof timelinePageSchema>

const hasNewSchema = z.object({ hasNew: z.boolean() })

/** タイムラインを20件読む（GET /api/timeline）。cursor より古い投稿を返す */
export function fetchTimeline(tab: TimelineTab, cursor: number | null): Promise<TimelinePage> {
  const params = new URLSearchParams({ tab })
  if (cursor !== null) {
    params.set('cursor', String(cursor))
  }
  return request(`/api/timeline?${params.toString()}`, timelinePageSchema, { auth: true })
}

/**
 * since より新しい、ほかの人の投稿があるか（GET /api/timeline/has-new）。
 * 投稿がまだ1件もないときは since=0 で聞く
 */
export async function fetchHasNew(tab: TimelineTab, since: number): Promise<boolean> {
  const params = new URLSearchParams({ tab, since: String(since) })
  const result = await request(`/api/timeline/has-new?${params.toString()}`, hasNewSchema, {
    auth: true,
  })
  return result.hasNew
}

/** 投稿する（POST /api/posts） */
export function createPost(body: string): Promise<Post> {
  return request('/api/posts', postSchema, { method: 'POST', body: { body }, auth: true })
}

/** 自分の投稿の本文を直す（PUT /api/posts/{id}） */
export function updatePost(id: number, body: string): Promise<Post> {
  return request(`/api/posts/${id}`, postSchema, { method: 'PUT', body: { body }, auth: true })
}

/** 自分の投稿を消す（DELETE /api/posts/{id}）。返事は中身なし（204） */
export async function deletePost(id: number): Promise<void> {
  await request(`/api/posts/${id}`, z.undefined(), { method: 'DELETE', auth: true })
}

/** 投稿を1件読む（GET /api/posts/{id}。S-04 投稿詳細） */
export function fetchPost(id: number): Promise<Post> {
  return request(`/api/posts/${id}`, postSchema, { auth: true })
}

/** いいねのあとの、サーバーの値（04 の5章） */
const likeResultSchema = z.object({ liked: z.boolean(), likeCount: z.number() })

export type LikeResult = z.infer<typeof likeResultSchema>

/** いいねする（POST /api/posts/{id}/like）。もう押してあっても、エラーにならない */
export function likePost(id: number): Promise<LikeResult> {
  return request(`/api/posts/${id}/like`, likeResultSchema, { method: 'POST', auth: true })
}

/** いいねを取り消す（DELETE /api/posts/{id}/like）。まだ押していなくても、エラーにならない */
export function unlikePost(id: number): Promise<LikeResult> {
  return request(`/api/posts/${id}/like`, likeResultSchema, { method: 'DELETE', auth: true })
}
