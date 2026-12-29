import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { setAccessToken } from '../../api/client'
import { createQueryClient } from '../../api/queryClient'
import { ok } from '../../test/fixtures'
import { server } from '../../test/server'
import { likeKey, sendLike, type LikeVariables } from './likeMutation'

// 送る順が来たときの判定（sendLike）を、画面を通さずに確かめる（2026-12-29 の再レビュー 中1）。
// 画面では、人が替わると clear() で順番待ちの列ごと消えるので、この判定まで来ない。
// それでも、前の人の操作を次の人の鍵で送らない守りとして、ここで確かめておく

/** いいねの API が呼ばれた記録（方法と鍵） */
function recordLikeCalls() {
  const calls: { method: string; token: string | null }[] = []
  const handle = ({ request }: { request: Request }) => {
    calls.push({ method: request.method, token: request.headers.get('Authorization') })
    return HttpResponse.json(ok({ liked: request.method === 'POST', likeCount: 1 }))
  }
  server.use(http.post('/api/posts/1/like', handle), http.delete('/api/posts/1/like', handle))
  return calls
}

function send(variables: LikeVariables) {
  const client = createQueryClient({ retry: false })
  return sendLike(variables, {
    client,
    meta: undefined,
    mutationKey: likeKey(variables.userId, variables.postId),
  })
}

describe('sendLike：送る順が来たときに、人が替わっていたら', () => {
  it.each([
    ['いいね', true],
    ['取り消し', false],
  ])('前の人の%sを、次の人の鍵で送らない', async (_name, liked) => {
    const calls = recordLikeCalls()
    // 太郎（1）が押したあとで、次郎（2）に替わった
    setAccessToken('access-jiro', 2)

    const result = await send({ postId: 1, liked, userId: 1 })

    expect(result).toBeNull()
    expect(calls).toEqual([])
  })

  it('替わっていなければ、その人の鍵で送る（比べるための確かめ）', async () => {
    const calls = recordLikeCalls()
    setAccessToken('access-taro', 1)

    const result = await send({ postId: 1, liked: true, userId: 1 })

    expect(result).toEqual({ liked: true, likeCount: 1 })
    expect(calls).toEqual([{ method: 'POST', token: 'Bearer access-taro' }])
  })
})
