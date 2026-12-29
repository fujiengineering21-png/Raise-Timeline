import { z } from 'zod'
import { request } from '../../api/client'
import { authorSchema } from '../posts/postApi'

/** コメント1件（docs/API設計.md） */
export const commentSchema = z.object({
  id: z.number(),
  author: authorSchema,
  body: z.string(),
  createdAt: z.string(),
  /** 自分のコメントか。自分のときだけ「…」メニュー（削除）を出す（R-505・R-507） */
  mine: z.boolean(),
})

export type Comment = z.infer<typeof commentSchema>

export const commentPageSchema = z.object({
  /** 古い順（R-504） */
  items: z.array(commentSchema),
  /** 続きを読むときに送る番号。もう続きがなければ null */
  nextCursor: z.number().nullable(),
})

export type CommentPage = z.infer<typeof commentPageSchema>

const commentCreatedSchema = z.object({ comment: commentSchema, commentCount: z.number() })

export type CommentCreated = z.infer<typeof commentCreatedSchema>

const commentDeletedSchema = z.object({ commentCount: z.number() })

/** コメントを20件読む（GET /api/posts/{id}/comments）。cursor より新しいコメントを古い順に返す */
export function fetchComments(postId: number, cursor: number | null): Promise<CommentPage> {
  const query = cursor === null ? '' : `?cursor=${cursor}`
  return request(`/api/posts/${postId}/comments${query}`, commentPageSchema, { auth: true })
}

/** コメントを書く（POST /api/posts/{id}/comments）。書いたコメントと、新しい数が返る */
export function createComment(postId: number, body: string): Promise<CommentCreated> {
  return request(`/api/posts/${postId}/comments`, commentCreatedSchema, {
    method: 'POST',
    body: { body },
    auth: true,
  })
}

/** 自分のコメントを消す（DELETE /api/comments/{id}）。新しい数が返る */
export async function deleteComment(id: number): Promise<number> {
  const result = await request(`/api/comments/${id}`, commentDeletedSchema, {
    method: 'DELETE',
    auth: true,
  })
  return result.commentCount
}
