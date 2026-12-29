import {
  infiniteQueryOptions,
  queryOptions,
  type InfiniteData,
  type QueryClient,
} from '@tanstack/react-query'
import { fetchPost, type LikeResult, type Post } from '../posts/postApi'
import { fetchComments, type Comment, type CommentPage } from './commentApi'

export type CommentFeed = InfiniteData<CommentPage>

export function postKey(id: number) {
  return ['post', id] as const
}

export function commentsKey(postId: number) {
  return ['comments', postId] as const
}

/**
 * 画面を離れたら覚えておかない。開き直すと、最新の投稿とコメントを読む（R-407 と同じ考え）。
 * 他の人の新しいコメントは、自動では入れない（画面に戻った・つながり直したときにも読み直さない）
 */
const FRESH_ON_OPEN = {
  staleTime: Infinity,
  gcTime: 0,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
} as const

/** 投稿1件（S-04） */
export function postQueryOptions(id: number) {
  return queryOptions({ queryKey: postKey(id), queryFn: () => fetchPost(id), ...FRESH_ON_OPEN })
}

/** コメントの一覧。古い順に20件ずつ（R-504） */
export function commentsQueryOptions(postId: number) {
  return infiniteQueryOptions({
    queryKey: commentsKey(postId),
    queryFn: ({ pageParam }) => fetchComments(postId, pageParam),
    initialPageParam: null as number | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    ...FRESH_ON_OPEN,
  })
}

/** 読んだコメントを、同じ ID を2回出さずに並べる */
export function feedComments(feed: CommentFeed | undefined): Comment[] {
  if (!feed) {
    return []
  }
  const seen = new Set<number>()
  return feed.pages
    .flatMap((page) => page.items)
    .filter((comment) => {
      if (seen.has(comment.id)) {
        return false
      }
      seen.add(comment.id)
      return true
    })
}

/** 投稿のコメントの数を、サーバーが返した値にする（R-506・R-508） */
export function setCommentCount(client: QueryClient, postId: number, count: number): void {
  client.setQueryData<Post>(postKey(postId), (post) =>
    post ? { ...post, commentCount: count } : post,
  )
}

/** 投稿を入れ替える（編集したとき） */
export function setPost(client: QueryClient, post: Post): void {
  client.setQueryData<Post>(postKey(post.id), post)
}

/**
 * いいねの返事（サーバーの値）を、詳細の投稿に入れる（R-405）。
 * 読み直しの途中なら、止めてから入れ、もう一度読む。止めないと、あとから届く
 * 読み直しの返事（いいねの前の値かもしれない）で戻ってしまう（2026-12-29 の再レビュー M1）
 */
export async function setDetailLike(
  client: QueryClient,
  postId: number,
  like: LikeResult,
): Promise<void> {
  const key = postKey(postId)
  const query = client.getQueryCache().find({ queryKey: key, exact: true })
  if (!query) {
    return
  }
  const reading = query.state.fetchStatus === 'fetching'
  await client.cancelQueries({ queryKey: key, exact: true })
  client.setQueryData<Post>(key, (post) =>
    post ? { ...post, likedByMe: like.liked, likeCount: like.likeCount } : post,
  )
  if (reading) {
    // 止めた読み直しの分（コメントの数など）を、読み直す
    void client.refetchQueries({ queryKey: key, exact: true })
  }
}

/**
 * 書いたコメントを、一覧のいちばん下に足す（R-506）。
 * - 一覧を最後まで読んでいるときだけ足す。途中なら足さない（下まで読むと、サーバーから届く）
 * - まだ一覧がない（最初の読み込み中・読めなかった）ときは、読み直す。
 *   読んでいる最中の返事は、書く前の中身かもしれないので、止めて読み直す（2026-12-29 のレビュー L6）
 */
export async function appendComment(
  client: QueryClient,
  postId: number,
  comment: Comment,
): Promise<void> {
  const key = commentsKey(postId)
  if (!client.getQueryData<CommentFeed>(key)) {
    // 読んでいる最中なら、先に止める。まだ一覧がないと、refetchQueries だけでは止めずに、
    // 読んでいる最中の返事（書く前の中身）を待つだけになるため
    await client.cancelQueries({ queryKey: key, exact: true })
    await client.refetchQueries({ queryKey: key, exact: true })
    return
  }
  client.setQueryData<CommentFeed>(key, (feed) => {
    const last = feed?.pages.at(-1)
    if (!feed || !last || last.nextCursor !== null) {
      return feed
    }
    const items = [...last.items.filter((item) => item.id !== comment.id), comment]
    return { ...feed, pages: [...feed.pages.slice(0, -1), { ...last, items }] }
  })
}

/**
 * 一覧からコメントを外す（R-508。もうないとき（404）も外す）。
 * 続きを読んでいる最中なら、先に止める。止めないと、読み終わったときに
 * 「読み始めた時点の一覧＋続き」で上書きされて、外したコメントが戻る（タイムラインと同じ。点検 C）
 */
export async function removeComment(
  client: QueryClient,
  postId: number,
  commentId: number,
): Promise<void> {
  await client.cancelQueries({ queryKey: commentsKey(postId), exact: true })
  client.setQueryData<CommentFeed>(commentsKey(postId), (feed) =>
    feed
      ? {
          ...feed,
          pages: feed.pages.map((page) => ({
            ...page,
            items: page.items.filter((item) => item.id !== commentId),
          })),
        }
      : feed,
  )
}
