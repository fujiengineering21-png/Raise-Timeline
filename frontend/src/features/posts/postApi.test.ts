import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import { REQUEST_TIMEOUT_MS, setAccessToken, UPLOAD_TIMEOUT_MS } from '../../api/client'
import { authResponse, fail, myPost, ok, taro } from '../../test/fixtures'
import { imageFile } from '../../test/images'
import { server } from '../../test/server'
import { createPost, updatePost } from './postApi'

/** fetch に渡した中身と、待つ時間を覚える（MSW の作り物へは、そのまま届く） */
function watchFetch() {
  const fetchSpy = vi.spyOn(globalThis, 'fetch')
  const timerSpy = vi.spyOn(globalThis, 'setTimeout')
  return {
    calls: () => fetchSpy.mock.calls.map(([, init]) => init ?? {}),
    timeouts: () => timerSpy.mock.calls.map(([, ms]) => ms),
  }
}

function headersOf(init: RequestInit): Record<string, string> {
  return init.headers as Record<string, string>
}

describe('画像を送る（multipart/form-data）', () => {
  it('画像つきの投稿は、本文と画像を FormData で送り、長めに待つ', async () => {
    setAccessToken('access-1', taro.id)
    server.use(
      http.post('/api/posts', () =>
        HttpResponse.json(ok(myPost(9, { imageUrl: 'https://images.test/posts/a.jpg' })), {
          status: 201,
        }),
      ),
    )
    const watched = watchFetch()
    const file = imageFile('jpeg')

    await expect(createPost('本文', file)).resolves.toMatchObject({ id: 9 })

    const [init] = watched.calls()
    expect(init?.body).toBeInstanceOf(FormData)
    const form = init?.body as FormData
    expect(form.get('body')).toBe('本文')
    expect(form.get('image')).toBe(file)
    // 区切りの印はブラウザが付けるので、Content-Type は自分で付けない
    expect(headersOf(init ?? {})['Content-Type']).toBeUndefined()
    expect(headersOf(init ?? {}).Authorization).toBe('Bearer access-1')
    expect(watched.timeouts()).toContain(UPLOAD_TIMEOUT_MS)
  })

  it('画像なしの投稿は、今までどおり JSON で送る', async () => {
    setAccessToken('access-1', taro.id)
    server.use(http.post('/api/posts', () => HttpResponse.json(ok(myPost(9)), { status: 201 })))
    const watched = watchFetch()

    await createPost('本文')

    const [init] = watched.calls()
    expect(init?.body).toBe(JSON.stringify({ body: '本文' }))
    expect(headersOf(init ?? {})['Content-Type']).toBe('application/json')
    expect(watched.timeouts()).toContain(REQUEST_TIMEOUT_MS)
  })

  it('編集で画像を外すときは、外す印を FormData で送る', async () => {
    setAccessToken('access-1', taro.id)
    server.use(http.put('/api/posts/7', () => HttpResponse.json(ok(myPost(7)))))
    const watched = watchFetch()

    await updatePost(7, '本文', { type: 'remove' })

    const form = watched.calls()[0]?.body as FormData
    expect(form.get('body')).toBe('本文')
    expect(form.get('removeImage')).toBe('true')
    expect(form.has('image')).toBe(false)
  })

  it('編集で画像を差し替えるときは、新しい画像を送る', async () => {
    setAccessToken('access-1', taro.id)
    server.use(http.put('/api/posts/7', () => HttpResponse.json(ok(myPost(7)))))
    const watched = watchFetch()
    const file = imageFile('webp')

    await updatePost(7, '本文', { type: 'replace', file })

    const form = watched.calls()[0]?.body as FormData
    expect(form.get('image')).toBe(file)
    expect(form.has('removeImage')).toBe(false)
    expect(watched.timeouts()).toContain(UPLOAD_TIMEOUT_MS)
  })

  it('期限切れで断られたら、出し直して同じ画像をもう一度送る', async () => {
    setAccessToken('old', taro.id)
    server.use(
      http.post('/api/posts', ({ request }) =>
        request.headers.get('Authorization') === 'Bearer new'
          ? HttpResponse.json(ok(myPost(9)), { status: 201 })
          : HttpResponse.json(fail('TOKEN_INVALID', '期限切れ'), { status: 401 }),
      ),
      http.post('/api/auth/refresh', () => HttpResponse.json(ok(authResponse('new')))),
    )
    const watched = watchFetch()
    const file = imageFile()

    await expect(createPost('本文', file)).resolves.toMatchObject({ id: 9 })

    const sentImages = watched
      .calls()
      .filter((init) => init.body instanceof FormData)
      .map((init) => (init.body as FormData).get('image'))
    expect(sentImages).toEqual([file, file])
  })
})
