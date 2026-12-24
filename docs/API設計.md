# API設計：Raise Timeline

- 版：v0.1
- 作成日：2026-12-24
- ステータス：認証の5つだけ（ほかの API は、作るときに足す）
- 親ドキュメント：[要件定義書](要件定義書.md)

画面（React）と APIサーバー（Spring Boot）の約束ごとを書く。

いま作ってあるのは、認証の5つの API だけ。

---

## 1. 共通の決まり

### 1.1 住所

- どの API も `/api/` で始まる
- 開発のときは、画面（5173）が `/api` を 8080 へ中継する
  - だから、画面からは同じ住所に見える
  - Cookie も、同じ住所のものとして扱われる

### 1.2 送る中身

- 本文は JSON（`Content-Type: application/json`）
- 文字は UTF-8

### 1.3 ログインが要る API

- 見出しに `Authorization: Bearer <アクセストークン>` を付ける
- アクセストークンは、登録・ログイン・出し直しの返事に入っている
- 期限は15分（[非機能要件](非機能要件.md) の N-13）

### 1.4 ログインが要らない API

- 新規登録・ログイン・出し直し・ログアウトの4つ
- この4つでは、届いたアクセストークンを読まない
  - 古い券が付いていても、断られない

---

## 2. 返事の形

### 2.1 共通の包み

成功でも失敗でも、同じ4つの項目で返す。

```json
{
  "success": true,
  "data": { },
  "error": null,
  "meta": null
}
```

- `success`：成功したか
- `data`：返すデータ（失敗のときは null）
- `error`：エラーの中身（成功のときは null）
- `meta`：件数などの補足（今は使わず null）
- 例外：204 の返事には、本文がない

### 2.2 エラーの中身

```json
{
  "success": false,
  "data": null,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "ユーザーIDを入れてください",
    "fields": { "handle": "ユーザーIDを入れてください" }
  },
  "meta": null
}
```

- `code`：プログラムで見分けるための記号（2.3）
- `message`：画面に出してよい日本語の文
  - SQL やプログラムの中身は入れない
- `fields`：入力欄ごとの理由
  - 欄の名前 → 日本語の文
  - 画面が、その欄の下に赤字で出す
  - ないときは空（`{}`）

### 2.3 エラーの記号

#### 400

- `VALIDATION_ERROR`：入力チェックに通らない
  - `fields` に欄ごとの理由が入る
- `INVALID_BODY`：本文が JSON として読めない
- `BAD_REQUEST`：そのほかの、形の正しくない依頼

#### 401

- `UNAUTHORIZED`：ログインが要るのに、券がない
  - 消えたユーザーの券で `/me` を呼んだときも
- `TOKEN_INVALID`：アクセストークンが切れた・正しくない
  - 画面は、これを見たら出し直し（3.3）をする
- `INVALID_CREDENTIALS`：メールアドレスかパスワードが違う
- `REFRESH_INVALID`：リフレッシュトークンが使えない
  - ない・切れた・止められた・盗まれた疑い
  - 画面は、ログイン画面へ移す

#### 403・404・405

- `FORBIDDEN`：その操作はできない
- `NOT_FOUND`：その住所はない
- `METHOD_NOT_ALLOWED`：その住所では使えない操作

#### 409

- `ALREADY_TAKEN`：メールアドレスかユーザーIDが使われている
  - `fields` に、どちらが使われているかが入る
- `REFRESH_RACED`：ほかの画面が、先に出し直した
  - 少し待って、もう一度出し直せば通る
  - Cookie は消さない

#### 429

- `TOO_MANY_FAILURES`：ログインの失敗が続いた
  - 15分ほど、正しいパスワードでも入れない

#### 500

- `INTERNAL_ERROR`：サーバーでエラーが起きた
  - 中身はサーバーのログにだけ残す

---

## 3. 認証の API

くわしい動きは [機能定義書 01](features/01_新規登録・ログイン.md)。

### 3.1 新規登録：POST /api/auth/signup

- ログイン：要らない
- 決まり：R-101〜R-103

送る中身：

```json
{
  "email": "rokuro@example.com",
  "password": "abc12345",
  "handle": "goro_6",
  "displayName": "六郎"
}
```

成功：201

```json
{
  "success": true,
  "data": {
    "user": {
      "id": 1,
      "handle": "goro_6",
      "displayName": "六郎",
      "bio": "",
      "createdAt": "2026-12-24T04:00:00Z"
    },
    "accessToken": "eyJ...",
    "expiresAt": "2026-12-24T04:15:00Z"
  },
  "error": null,
  "meta": null
}
```

- 返事と一緒に、リフレッシュトークンの Cookie を付ける（3.6）
- `user` に、メールアドレスとパスワードは入れない
- リフレッシュトークンは、本文に入れない

失敗：

- 400 `VALIDATION_ERROR`・`INVALID_BODY`
- 409 `ALREADY_TAKEN`

### 3.2 ログイン：POST /api/auth/login

- ログイン：要らない
- 決まり：R-104・R-110

送る中身：

```json
{
  "email": "rokuro@example.com",
  "password": "abc12345"
}
```

成功：200

- 本文は 3.1 と同じ形
- Cookie も 3.1 と同じ

失敗：

- 400 `VALIDATION_ERROR`（空の欄がある）
- 401 `INVALID_CREDENTIALS`
  - メールアドレスがない場合も、パスワード違いと同じ返事
- 429 `TOO_MANY_FAILURES`

### 3.3 出し直し：POST /api/auth/refresh

- ログイン：要らない（Cookie の券で確かめる）
- 決まり：R-105
- 本文は送らない

成功：200

- 本文は 3.1 と同じ形（新しいアクセストークン）
- 新しいリフレッシュトークンの Cookie を付ける
  - 古い券は、使用済みになる
  - 7日は、ここから数え直す

失敗：

- 401 `REFRESH_INVALID`
  - 返事と一緒に、Cookie を消す
- 409 `REFRESH_RACED`
  - 使用済みになって30秒以内の券が、もう一度届いた
  - 2つのタブが同時に出し直したときに起きる
  - 画面は 300ミリ秒 待って、1回だけやり直す

使用済みになって30秒より後の券が届いたら：

- 盗まれたとみなす
- 同じログインから続く券（家族）を、全部止める
- 返事は 401 `REFRESH_INVALID`

### 3.4 ログアウト：POST /api/auth/logout

- ログイン：要らない（Cookie の券で確かめる）
- 決まり：R-106
- 本文は送らない

成功：204（本文なし）

- Cookie の券の家族を、全部止める
- 返事と一緒に、Cookie を消す
- 券がない・もう使えないときも 204
  - 何度呼んでも、同じ結果になる
- ほかの端末のログイン（別の家族）は、止めない

### 3.5 自分の情報：GET /api/auth/me

- ログイン：要る（`Authorization` の見出し）

成功：200

```json
{
  "success": true,
  "data": {
    "id": 1,
    "handle": "goro_6",
    "displayName": "六郎",
    "bio": "",
    "createdAt": "2026-12-24T04:00:00Z"
  },
  "error": null,
  "meta": null
}
```

失敗：

- 401 `TOKEN_INVALID`（券が切れた・正しくない）
- 401 `UNAUTHORIZED`（券がない・ユーザーが消えた）

### 3.6 リフレッシュトークンの Cookie

- 名前：`rt_refresh`
- 中身：32バイトの乱数（Base64URL で43文字）
  - DB には SHA-256 の値だけを置く（[DB設計](DB設計.md) の 3.6）
- 属性
  - `HttpOnly`：画面の JavaScript からは読めない
  - `Secure`：https のときだけ送る
    - localhost は、http でも送られる（Chrome で確かめた）
    - 切り替えは `raise.auth.cookie-secure`
  - `SameSite=Strict`：ほかのサイトからの依頼には付かない
  - `Path=/api/auth`：認証の API にだけ送る
  - `Max-Age=604800`：7日
- 消すときは、同じ属性で `Max-Age=0` を返す

---

## 4. 変更履歴

- v0.1（2026-12-24）：認証の5つの API を書いた
