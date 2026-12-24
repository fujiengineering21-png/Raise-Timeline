import { z } from 'zod'
import { authResponseSchema, envelopeSchema, type AuthResponse } from './schemas'

const CONNECTION_MESSAGE = 'サーバーに接続できません'
const SERVER_ERROR_MESSAGE = 'サーバーでエラーが起きました'
const INVALID_RESPONSE_MESSAGE = 'サーバーから届いたデータの形が正しくありません'

/** サーバーの返事を待つ最大の時間（ミリ秒）。過ぎたらあきらめて「サーバーに接続できません」にする */
export const REQUEST_TIMEOUT_MS = 15_000

/** ほかのタブと同時に出し直して負けたとき（409）、やり直すまで待つ時間（ミリ秒） */
export const RACE_RETRY_DELAY_MS = 300

/** サーバーにつながらない、または API の返事ではないものが届いた */
export class ConnectionError extends Error {
  constructor() {
    super(CONNECTION_MESSAGE)
    this.name = 'ConnectionError'
  }
}

/** サーバーが「失敗」を返した。message はサーバーの日本語のメッセージ */
export class ApiError extends Error {
  readonly code: string
  readonly status: number
  /** 項目ごとの理由（項目名 → 日本語の文）。入力欄の下に出す */
  readonly fields: Readonly<Record<string, string>>

  constructor(code: string, message: string, status: number, fields: Record<string, string> = {}) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.status = status
    this.fields = { ...fields }
  }
}

// ---- アクセストークン（メモリにだけ持つ。localStorage には入れない） ----

let accessToken: string | null = null

/** ログイン・出し直しで受け取ったアクセストークンを持つ。null で捨てる */
export function setAccessToken(token: string | null): void {
  accessToken = token
}

/** 出し直しもできず、ログインが切れたときに呼ぶ関数（AuthProvider が登録する） */
let sessionExpiredHandler: (() => void) | null = null

export function setSessionExpiredHandler(handler: (() => void) | null): void {
  sessionExpiredHandler = handler
}

// ---- 通信 ----

interface RequestOptions {
  method?: 'GET' | 'POST'
  body?: unknown
  /** アクセストークンを付けるか。付けた依頼が期限切れで断られたら、出し直してやり直す */
  auth?: boolean
}

interface RawResponse {
  status: number
  /** JSON の中身。204（中身なし）のときは undefined */
  body: unknown
}

/** fetch して、時間切れ・JSON でない返事を ConnectionError にする */
async function send(path: string, options: RequestOptions): Promise<RawResponse> {
  // テスト（jsdom）でも動くように、相対パスを画面の住所を基準にした完全な URL に直す
  const url = new URL(path, window.location.origin)
  const headers: Record<string, string> = {}
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json'
  }
  if (options.auth && accessToken) {
    headers.Authorization = `Bearer ${accessToken}`
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  try {
    const response = await fetch(url, {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      // リフレッシュトークンの Cookie は、同じ住所への依頼にだけ付ける
      credentials: 'same-origin',
      signal: controller.signal,
    })
    if (response.status === 204) {
      return { status: 204, body: undefined }
    }
    return { status: response.status, body: (await response.json()) as unknown }
  } catch {
    throw new ConnectionError()
  } finally {
    clearTimeout(timer)
  }
}

/** 共通の包みをはずし、data が schema の形かを確かめる */
function unwrap<T>({ status, body }: RawResponse, schema: z.ZodType<T>): T {
  const envelope = envelopeSchema.safeParse(body)
  if (!envelope.success) {
    throw new ConnectionError()
  }
  if (!envelope.data.success) {
    const error = envelope.data.error
    throw new ApiError(
      error?.code ?? 'UNKNOWN',
      error?.message ?? SERVER_ERROR_MESSAGE,
      status,
      error?.fields ?? {},
    )
  }
  const data = schema.safeParse(envelope.data.data)
  if (!data.success) {
    throw new ApiError('INVALID_RESPONSE', INVALID_RESPONSE_MESSAGE, status)
  }
  return data.data
}

async function requestOnce<T>(
  path: string,
  schema: z.ZodType<T>,
  options: RequestOptions,
): Promise<T> {
  return unwrap(await send(path, options), schema)
}

function isTokenExpired(error: unknown): boolean {
  return error instanceof ApiError && error.code === 'TOKEN_INVALID'
}

/**
 * API とやりとりする。アクセストークンを付けた依頼が期限切れ（401 TOKEN_INVALID）で断られたら、
 * 裏で出し直して、同じ依頼を1回だけやり直す。出し直しもできなければ、ログインが切れたと知らせる。
 */
export async function request<T>(
  path: string,
  schema: z.ZodType<T>,
  options: RequestOptions = {},
): Promise<T> {
  try {
    return await requestOnce(path, schema, options)
  } catch (error) {
    if (!options.auth || !isTokenExpired(error)) {
      throw error
    }
  }
  try {
    await refreshSession()
  } catch (refreshError) {
    if (refreshError instanceof ApiError && refreshError.status === 401) {
      sessionExpiredHandler?.()
    }
    throw refreshError
  }
  return requestOnce(path, schema, options)
}

/** 中身の返事がない（204）POST。失敗の返事なら ApiError にする */
export async function postNoContent(path: string): Promise<void> {
  const response = await send(path, { method: 'POST' })
  if (response.status !== 204) {
    unwrap(response, z.unknown())
  }
}

// ---- 出し直し（いくつ同時に頼まれても、サーバーへは1回だけ） ----

let refreshing: Promise<AuthResponse> | null = null

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function refreshOnce(): Promise<AuthResponse> {
  return requestOnce('/api/auth/refresh', authResponseSchema, { method: 'POST' })
}

async function doRefresh(): Promise<AuthResponse> {
  let response: AuthResponse
  try {
    response = await refreshOnce()
  } catch (error) {
    if (!(error instanceof ApiError && error.code === 'REFRESH_RACED')) {
      if (error instanceof ApiError && error.status === 401) {
        setAccessToken(null)
      }
      throw error
    }
    // ほかのタブが先に出し直した。Cookie はもう新しい券に替わっているので、少し待ってやり直す
    await delay(RACE_RETRY_DELAY_MS)
    response = await refreshOnce()
  }
  setAccessToken(response.accessToken)
  return response
}

/**
 * リフレッシュトークン（Cookie）で、新しいアクセストークンを受け取る。
 * 出し直しの途中にまた頼まれたら、同じ結果を待つ（React の開発モードで2回呼ばれても1回になる）。
 */
export function refreshSession(): Promise<AuthResponse> {
  refreshing ??= doRefresh().finally(() => {
    refreshing = null
  })
  return refreshing
}

/** 出し直しの途中なら、終わるまで待つ（成功でも失敗でも）。ログアウトの前に使う */
export async function waitForRefresh(): Promise<void> {
  if (refreshing) {
    await refreshing.catch(() => undefined)
  }
}

/** 画面に出すエラーの文。知らない種類のエラーは、つながらないものとして扱う */
export function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : CONNECTION_MESSAGE
}
