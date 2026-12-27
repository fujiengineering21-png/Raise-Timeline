import { http, HttpResponse } from 'msw'
import { authResponse, emptyPage, fail, ok, taro } from './fixtures'

/**
 * ふだんの返事。テストごとに server.use(...) で差し替える。
 * 何もしなければ、リフレッシュトークンの Cookie がない（未ログイン）状態になる
 */
export const handlers = [
  http.post('/api/auth/refresh', () =>
    HttpResponse.json(
      fail('REFRESH_INVALID', 'ログインの期限が切れました。もう一度ログインしてください'),
      { status: 401 },
    ),
  ),
  http.post('/api/auth/login', () => HttpResponse.json(ok(authResponse()))),
  http.post('/api/auth/signup', () => HttpResponse.json(ok(authResponse()), { status: 201 })),
  http.post('/api/auth/logout', () => new HttpResponse(null, { status: 204 })),
  http.get('/api/auth/me', () => HttpResponse.json(ok(taro))),
  http.get('/api/timeline', () => HttpResponse.json(ok(emptyPage))),
  http.get('/api/timeline/has-new', () => HttpResponse.json(ok({ hasNew: false }))),
]

/** Cookie が生きている（開いたときの出し直しが通る）ことにする */
export const refreshSucceeds = http.post('/api/auth/refresh', () =>
  HttpResponse.json(ok(authResponse('access-refreshed'))),
)
