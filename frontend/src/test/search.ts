import { http, HttpResponse } from 'msw'
import type { FollowRow } from '../features/profile/profileApi'
import { fail, ok } from './fixtures'
import { server } from './server'

/** 検索の作り物の返事：行の一覧か、失敗（500）か、押しすぎ（429） */
export type SearchAnswer = FollowRow[] | 'error' | 'tooMany'

/**
 * GET /api/search/users の作り物。rows は並び順のまま、offset から pageSize 件を返す。
 * answer に関数を渡すと、届いた言葉ごとに返事を変えられる。
 * hold に門の wait を返すと、その呼び出しだけ、門が開くまで返事を待たせる（読み込み中を試す）
 */
export function serveSearch(
  answer: SearchAnswer | ((q: string) => SearchAnswer),
  pageSize = 20,
  hold?: (params: URLSearchParams) => Promise<void> | undefined,
): URLSearchParams[] {
  const calls: URLSearchParams[] = []
  server.use(
    http.get('/api/search/users', async ({ request }) => {
      const params = new URL(request.url).searchParams
      calls.push(params)
      await hold?.(params)
      const rows = typeof answer === 'function' ? answer(params.get('q') ?? '') : answer
      if (rows === 'error') {
        return HttpResponse.json(fail('INTERNAL_ERROR', '不具合'), { status: 500 })
      }
      if (rows === 'tooMany') {
        return HttpResponse.json(fail('TOO_MANY_REQUESTS', '押しすぎ'), { status: 429 })
      }
      const start = Number(params.get('offset') ?? '0')
      const page = rows.slice(start, start + pageSize)
      const nextOffset = start + pageSize < rows.length ? start + pageSize : null
      return HttpResponse.json(ok({ items: page, nextOffset }))
    }),
  )
  return calls
}
