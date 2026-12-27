import { delay, http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import { fetchMe, login, logout } from '../features/auth/authApi'
import { deletePost, fetchTimeline, updatePost } from '../features/posts/postApi'
import { authResponse, fail, makePost, ok, jiro, taro } from '../test/fixtures'
import { server } from '../test/server'
import {
  ApiError,
  ConnectionError,
  errorMessage,
  isConnectionOrServerFailure,
  refreshSession,
  setAccessToken,
  setAccountSwitchedHandler,
  setSessionExpiredHandler,
} from './client'

const TOKEN_INVALID = fail(
  'TOKEN_INVALID',
  'ログインの期限が切れました。もう一度ログインしてください',
)
const REFRESH_INVALID = fail(
  'REFRESH_INVALID',
  'ログインの期限が切れました。もう一度ログインしてください',
)

/** 古いアクセストークンは断り、出し直したものだけ通す /me。出し直しの回数を数える */
function expireOldToken(
  refresh: () => Response = () => HttpResponse.json(ok(authResponse('new'))),
) {
  const counts = { refresh: 0, me: 0 }
  server.use(
    http.get('/api/auth/me', ({ request }) => {
      counts.me += 1
      return request.headers.get('Authorization') === 'Bearer new'
        ? HttpResponse.json(ok(taro))
        : HttpResponse.json(TOKEN_INVALID, { status: 401 })
    }),
    http.post('/api/auth/refresh', async () => {
      counts.refresh += 1
      await delay(10)
      return refresh()
    }),
  )
  return counts
}

describe('アクセストークンの付け方と出し直し', () => {
  it('期限切れで断られたら、裏で出し直して同じ依頼を1回だけやり直す', async () => {
    setAccessToken('old')
    const counts = expireOldToken()

    await expect(fetchMe()).resolves.toEqual(taro)

    expect(counts).toEqual({ refresh: 1, me: 2 })
  })

  it('同時にいくつ断られても、出し直しは1回にまとめる', async () => {
    setAccessToken('old')
    const counts = expireOldToken()

    await Promise.all([fetchMe(), fetchMe(), fetchMe()])

    expect(counts.refresh).toBe(1)
  })

  it('出し直しもできなければ、ログインが切れたと知らせて、トークンを捨てる', async () => {
    setAccessToken('old')
    const expired = vi.fn()
    setSessionExpiredHandler(expired)
    expireOldToken(() => HttpResponse.json(REFRESH_INVALID, { status: 401 }))

    const error = await fetchMe().catch((e: unknown) => e)

    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).code).toBe('REFRESH_INVALID')
    expect(expired).toHaveBeenCalledOnce()
    // 捨てたので、次の依頼にはもう付かない
    let authorization: string | null = 'not-called'
    server.use(
      http.get('/api/auth/me', ({ request }) => {
        authorization = request.headers.get('Authorization')
        return HttpResponse.json(ok(taro))
      }),
    )
    await fetchMe()
    expect(authorization).toBeNull()
  })

  it('ほかのタブに先を越された（409）ときは、少し待ってもう1回だけ出し直す', async () => {
    let calls = 0
    server.use(
      http.post('/api/auth/refresh', () => {
        calls += 1
        return calls === 1
          ? HttpResponse.json(fail('REFRESH_RACED', 'もう一度お試しください'), { status: 409 })
          : HttpResponse.json(ok(authResponse('new')))
      }),
    )

    await expect(refreshSession()).resolves.toMatchObject({ accessToken: 'new' })
    expect(calls).toBe(2)
  })

  it('出し直しがつながらないときは、ログイン切れとはせずに知らせない', async () => {
    setAccessToken('old')
    const expired = vi.fn()
    setSessionExpiredHandler(expired)
    expireOldToken(() => HttpResponse.error())

    await expect(fetchMe()).rejects.toBeInstanceOf(ConnectionError)
    expect(expired).not.toHaveBeenCalled()
  })

  it('ログインのように、トークンを付けない依頼の 401 では出し直さない', async () => {
    const refresh = vi.fn()
    server.use(
      http.post('/api/auth/login', () =>
        HttpResponse.json(fail('INVALID_CREDENTIALS', 'メールアドレスかパスワードが違います'), {
          status: 401,
        }),
      ),
      http.post('/api/auth/refresh', () => {
        refresh()
        return HttpResponse.json(ok(authResponse()))
      }),
    )

    const error = await login({ email: 'a@example.com', password: 'x' }).catch((e: unknown) => e)

    expect(error).toMatchObject({ status: 401, message: 'メールアドレスかパスワードが違います' })
    expect(refresh).not.toHaveBeenCalled()
  })

  it('同じ人の券に出し直したなら、そのままやり直す', async () => {
    setAccessToken('old', taro.id)
    const switched = vi.fn()
    setAccountSwitchedHandler(switched)
    const counts = expireOldToken()

    await expect(fetchMe()).resolves.toEqual(taro)

    expect(counts).toEqual({ refresh: 1, me: 2 })
    expect(switched).not.toHaveBeenCalled()
  })

  it('出し直したら別の人の券だったときは、やり直さずに知らせる（M4）', async () => {
    setAccessToken('old', taro.id)
    const switched = vi.fn()
    setAccountSwitchedHandler(switched)
    const counts = expireOldToken(() => HttpResponse.json(ok(authResponse('new', jiro))))

    const error = await fetchMe().catch((e: unknown) => e)

    expect(error).toMatchObject({ code: 'ACCOUNT_SWITCHED', status: 409 })
    // 前の人のつもりの依頼を、別の人として送り直していない
    expect(counts).toEqual({ refresh: 1, me: 1 })
    expect(switched).toHaveBeenCalledOnce()
    expect(switched).toHaveBeenCalledWith(jiro)
  })

  it('同時にいくつ断られても、人の入れ替わりは1回だけ知らせる', async () => {
    setAccessToken('old', taro.id)
    const switched = vi.fn()
    setAccountSwitchedHandler(switched)
    expireOldToken(() => HttpResponse.json(ok(authResponse('new', jiro))))

    const results = await Promise.allSettled([fetchMe(), fetchMe()])

    expect(results.map((r) => r.status)).toEqual(['rejected', 'rejected'])
    expect(switched).toHaveBeenCalledOnce()
  })

  it('期限切れ以外の 401 では出し直さない', async () => {
    setAccessToken('old')
    server.use(
      http.get('/api/auth/me', () =>
        HttpResponse.json(fail('UNAUTHORIZED', 'ログインしてください'), { status: 401 }),
      ),
    )

    await expect(fetchMe()).rejects.toMatchObject({ code: 'UNAUTHORIZED' })
  })
})

describe('返事の確かめ方', () => {
  it('つながらない・JSON でない・包みの形でない返事は ConnectionError', async () => {
    for (const reply of [
      () => HttpResponse.error(),
      () => new HttpResponse('<html>', { status: 502 }),
      () => HttpResponse.json({ hello: 'world' }),
    ]) {
      server.use(http.get('/api/auth/me', reply))
      await expect(fetchMe()).rejects.toBeInstanceOf(ConnectionError)
    }
  })

  it('data の形が違えば、決まった日本語の文の ApiError', async () => {
    server.use(http.get('/api/auth/me', () => HttpResponse.json(ok({ id: 'x' }))))

    await expect(fetchMe()).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
      message: 'サーバーから届いたデータの形が正しくありません',
    })
  })

  it('失敗の包みに中身がなければ、決まった文にする', async () => {
    server.use(
      http.get('/api/auth/me', () =>
        HttpResponse.json({ success: false, data: null, error: null }, { status: 500 }),
      ),
    )

    await expect(fetchMe()).rejects.toMatchObject({
      code: 'UNKNOWN',
      status: 500,
      message: 'サーバーでエラーが起きました',
    })
  })

  it('ログアウトは 204 で終わり、失敗の包みなら ApiError', async () => {
    await expect(logout()).resolves.toBeUndefined()

    server.use(
      http.post('/api/auth/logout', () =>
        HttpResponse.json(fail('INTERNAL_ERROR', 'サーバーでエラーが起きました'), { status: 500 }),
      ),
    )
    await expect(logout()).rejects.toMatchObject({ status: 500 })
  })

  it('削除（DELETE・204）も、期限切れなら出し直して1回だけやり直す', async () => {
    setAccessToken('old', taro.id)
    let deletes = 0
    server.use(
      http.delete('/api/posts/7', ({ request }) => {
        deletes += 1
        return request.headers.get('Authorization') === 'Bearer new'
          ? new HttpResponse(null, { status: 204 })
          : HttpResponse.json(TOKEN_INVALID, { status: 401 })
      }),
      http.post('/api/auth/refresh', () => HttpResponse.json(ok(authResponse('new')))),
    )

    await expect(deletePost(7)).resolves.toBeUndefined()
    expect(deletes).toBe(2)
  })

  it('編集（PUT）は本文を JSON で送り、返事の投稿の形を確かめる', async () => {
    setAccessToken('access-1', taro.id)
    let sent: unknown
    server.use(
      http.put('/api/posts/7', async ({ request }) => {
        sent = await request.json()
        return HttpResponse.json(ok(makePost(7, { body: '直した' })))
      }),
    )

    await expect(updatePost(7, '直した')).resolves.toMatchObject({ id: 7, body: '直した' })
    expect(sent).toEqual({ body: '直した' })
  })

  it('204 なのに中身が要る依頼は、形の違う返事として扱う', async () => {
    setAccessToken('access-1', taro.id)
    server.use(http.get('/api/timeline', () => new HttpResponse(null, { status: 204 })))

    await expect(fetchTimeline('all', null)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
  })

  it('通信の失敗とサーバーの不具合（500 など・形の違う返事）を見分ける', () => {
    expect(isConnectionOrServerFailure(new ConnectionError())).toBe(true)
    expect(isConnectionOrServerFailure(new Error('x'))).toBe(true)
    expect(isConnectionOrServerFailure(new ApiError('INTERNAL_ERROR', 'x', 500))).toBe(true)
    expect(isConnectionOrServerFailure(new ApiError('INVALID_RESPONSE', 'x', 200))).toBe(true)
    expect(isConnectionOrServerFailure(new ApiError('VALIDATION_ERROR', 'x', 400))).toBe(false)
    expect(isConnectionOrServerFailure(new ApiError('REFRESH_INVALID', 'x', 401))).toBe(false)
  })

  it('画面に出す文：ApiError はサーバーの文、ほかはつながらない文', () => {
    expect(errorMessage(new ApiError('X', 'サーバーの文', 400))).toBe('サーバーの文')
    expect(errorMessage(new Error('英語'))).toBe('サーバーに接続できません')
  })
})
