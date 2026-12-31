import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'
import { IMAGE_REFRESH_INTERVAL_MS, onImageRefresh, refreshImageUrls } from './imageRefresh'

function clientWithQueries(): QueryClient {
  const client = new QueryClient()
  for (const key of ['timeline', 'post', 'comments', 'profile', 'follows', 'userSearch', 'other']) {
    client.setQueryData([key, 1], { value: key })
  }
  return client
}

function invalidated(client: QueryClient): string[] {
  return client
    .getQueryCache()
    .getAll()
    .filter((query) => query.state.isInvalidated)
    .map((query) => String(query.queryKey[0]))
}

describe('refreshImageUrls（画像の住所を読み直す）', () => {
  it('画像の住所が入ったデータだけを、読み直しの対象にする', () => {
    const client = clientWithQueries()

    expect(refreshImageUrls(client, 1_000)).toBe(true)

    expect(invalidated(client).sort()).toEqual(
      ['comments', 'follows', 'post', 'profile', 'timeline', 'userSearch'].sort(),
    )
  })

  it('1分に1回まで。1分たてば、また読み直す', () => {
    const client = clientWithQueries()
    const listener = vi.fn()
    onImageRefresh(listener)

    expect(refreshImageUrls(client, 1_000)).toBe(true)
    expect(refreshImageUrls(client, 1_000 + IMAGE_REFRESH_INTERVAL_MS - 1)).toBe(false)
    expect(listener).toHaveBeenCalledTimes(1)
    expect(refreshImageUrls(client, 1_000 + IMAGE_REFRESH_INTERVAL_MS)).toBe(true)
    expect(listener).toHaveBeenCalledTimes(2)
  })

  it('外した関数は、もう呼ばない', () => {
    const client = clientWithQueries()
    const listener = vi.fn()
    const off = onImageRefresh(listener)
    off()

    refreshImageUrls(client, 1_000)

    expect(listener).not.toHaveBeenCalled()
  })
})
