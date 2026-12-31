import { z } from 'zod'
import { request, UPLOAD_TIMEOUT_MS } from '../../api/client'
import { imageForm, KEEP_IMAGE, type ImageChange } from '../../lib/imageFile'

/** タイムラインのタブ（機能定義書 02 の5章）。サーバーへは、この名前のまま送る */
export type TimelineTab = 'all' | 'following'

/** 投稿した人・コメントした人（画面に出してよいものだけ） */
export const authorSchema = z.object({
  id: z.number(),
  handle: z.string(),
  displayName: z.string(),
  /** アイコンの住所（署名付き URL。15分で切れる）。ないときは人型のアイコンを出す（R-606） */
  iconUrl: z.string().nullish(),
})

/** 投稿1件（docs/API設計.md） */
export const postSchema = z.object({
  id: z.number(),
  author: authorSchema,
  body: z.string(),
  /** 画像の住所（署名付き URL。15分で切れる）。画像がなければ来ない（R-304） */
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

/** 画像の項目の名前（サーバーの PostController と同じ） */
const IMAGE_FIELD = 'image'
const REMOVE_IMAGE_FIELD = 'removeImage'

/**
 * 投稿する（POST /api/posts）。
 * 画像があれば、本文と一緒に multipart/form-data で送る（R-304）。なければ JSON で送る
 */
export function createPost(body: string, image: File | null = null): Promise<Post> {
  if (image === null) {
    return request('/api/posts', postSchema, { method: 'POST', body: { body }, auth: true })
  }
  return request('/api/posts', postSchema, {
    method: 'POST',
    body: imageForm({ body }, { type: 'replace', file: image }, IMAGE_FIELD, REMOVE_IMAGE_FIELD),
    auth: true,
    timeoutMs: UPLOAD_TIMEOUT_MS,
  })
}

/**
 * 自分の投稿を直す（PUT /api/posts/{id}。R-307）。
 * 画像を変えないときは JSON。付ける・差し替える・外すときは multipart/form-data で送る
 */
export function updatePost(
  id: number,
  body: string,
  change: ImageChange = KEEP_IMAGE,
): Promise<Post> {
  if (change.type === 'keep') {
    return request(`/api/posts/${id}`, postSchema, { method: 'PUT', body: { body }, auth: true })
  }
  return request(`/api/posts/${id}`, postSchema, {
    method: 'PUT',
    body: imageForm({ body }, change, IMAGE_FIELD, REMOVE_IMAGE_FIELD),
    auth: true,
    timeoutMs: change.type === 'replace' ? UPLOAD_TIMEOUT_MS : undefined,
  })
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
