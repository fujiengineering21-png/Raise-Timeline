import { z } from 'zod'
import { ACCOUNT_SWITCHED } from '../lib/messages'
import { authResponseSchema, envelopeSchema, type AuthResponse, type User } from './schemas'

const CONNECTION_MESSAGE = 'サーバーに接続できません'
const SERVER_ERROR_MESSAGE = 'サーバーでエラーが起きました'
const INVALID_RESPONSE_MESSAGE = 'サーバーから届いたデータの形が正しくありません'

/** サーバーの返事を待つ最大の時間（ミリ秒）。過ぎたらあきらめて「サーバーに接続できません」にする */
export const REQUEST_TIMEOUT_MS = 15_000

/**
 * 画像を送るときに待つ最大の時間（ミリ秒）。5MB の画像は、遅い回線だと15秒では送り終わらないため長くする。
 * サーバーは受け取ったあと、画像を作り直して S3 に置くので、その分も待つ
 */
export const UPLOAD_TIMEOUT_MS = 60_000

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
/** アクセストークンの持ち主。出し直しで別の人に替わったことに気づくために持つ */
let currentUserId: number | null = null

/**
 * ログイン・出し直しで受け取ったアクセストークンと、その持ち主を持つ。
 * token を null にすると、持ち主も一緒に捨てる
 */
export function setAccessToken(token: string | null, userId: number | null = null): void {
  accessToken = token
  currentUserId = token === null ? null : userId
}

/** 今ログインしている人の ID（アクセストークンの持ち主）。ログインしていなければ null */
export function getCurrentUserId(): number | null {
  return currentUserId
}

/** 出し直しもできず、ログインが切れたときに呼ぶ関数（AuthProvider が登録する） */
let sessionExpiredHandler: (() => void) | null = null

export function setSessionExpiredHandler(handler: (() => void) | null): void {
  sessionExpiredHandler = handler
}

/**
 * 出し直したら、別の人の券に替わっていたときに呼ぶ関数（AuthProvider が登録する）。
 * Cookie はタブの間で共有なので、ほかのタブで別の人がログインすると起きる
 */
let accountSwitchedHandler: ((user: User) => void) | null = null

export function setAccountSwitchedHandler(handler: ((user: User) => void) | null): void {
  accountSwitchedHandler = handler
}

// ---- 通信 ----

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE'
  /**
   * 送る中身。ふつうは JSON にして送る。FormData（画像を送る形）なら、そのまま送る。
   * そのときの Content-Type は、区切りの印を付けてブラウザが決めるので、ここでは付けない
   */
  body?: unknown
  /** アクセストークンを付けるか。付けた依頼が期限切れで断られたら、出し直してやり直す */
  auth?: boolean
  /** 返事を待つ最大の時間（ミリ秒）。なければ REQUEST_TIMEOUT_MS */
  timeoutMs?: number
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
  const form = options.body instanceof FormData ? options.body : null
  if (options.body !== undefined && form === null) {
    headers['Content-Type'] = 'application/json'
  }
  if (options.auth && accessToken) {
    headers.Authorization = `Bearer ${accessToken}`
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? REQUEST_TIMEOUT_MS)
  try {
    const response = await fetch(url, {
      method: options.method ?? 'GET',
      headers,
      body: form ?? (options.body === undefined ? undefined : JSON.stringify(options.body)),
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

/**
 * 共通の包みをはずし、data が schema の形かを確かめる。
 * 中身のない成功（204。削除など）は、包みがないので、schema に undefined を渡して確かめる
 */
function unwrap<T>({ status, body }: RawResponse, schema: z.ZodType<T>): T {
  if (status === 204) {
    const empty = schema.safeParse(undefined)
    if (!empty.success) {
      throw new ApiError('INVALID_RESPONSE', INVALID_RESPONSE_MESSAGE, status)
    }
    return empty.data
  }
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
  // だれとして送ったかを、最初に覚えておく（やり直すときに、同じ人かを比べる）
  const sentAs = currentUserId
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
  // 別の人に替わっていたら、やり直さない。前の人のつもりの操作を、別の人として送らないため
  if (sentAs !== null && currentUserId !== sentAs) {
    throw new ApiError('ACCOUNT_SWITCHED', ACCOUNT_SWITCHED, 409)
  }
  return requestOnce(path, schema, options)
}

/** 中身の返事がない（204）POST。失敗の返事なら ApiError にする */
export async function postNoContent(path: string): Promise<void> {
  const response = await send(path, { method: 'POST' })
  unwrap(response, z.unknown())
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
  const previousUserId = currentUserId
  setAccessToken(response.accessToken, response.user.id)
  if (previousUserId !== null && previousUserId !== response.user.id) {
    accountSwitchedHandler?.(response.user)
  }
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

/**
 * 通信の失敗か、サーバーの不具合か（機能定義書 01 の6章）。
 * どちらも、お知らせで「通信に失敗しました…」を出す。サーバーの文（英語や内部の話のこともある）は出さない
 */
export function isConnectionOrServerFailure(error: unknown): boolean {
  if (!(error instanceof ApiError)) {
    return true
  }
  return error.status >= 500 || error.code === 'INVALID_RESPONSE'
}

/** 画面に出すエラーの文。知らない種類のエラーは、つながらないものとして扱う */
export function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : CONNECTION_MESSAGE
}
