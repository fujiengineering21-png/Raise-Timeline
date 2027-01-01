# API設計：Raise Timeline

- 版：v0.9
- 作成日：2026-12-24
- ステータス：認証・タイムライン・投稿・いいね・コメント・
  プロフィール・フォロー・ユーザー検索・投稿の画像・アイコン画像
- 親ドキュメント：[要件定義書](要件定義書.md)

画面（React）と APIサーバー（Spring Boot）の約束ごとを書く。

いま作ってあるのは、3〜9章の API。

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
- 画像を送るときだけ、`multipart/form-data` で送る
  - 投稿（4.4・4.5）とプロフィール（7.3）
  - 画像を変えないときは、今までどおり JSON でもよい
  - 1回で送れるのは、全部で6MBまで（画像は5MBまで）

### 1.3 ログインが要る API

- 見出しに `Authorization: Bearer <アクセストークン>` を付ける
- アクセストークンは、登録・ログイン・出し直しの返事に入っている
- 期限は15分（[非機能要件](非機能要件.md) の N-13）

### 1.4 ログインが要らない API

- 新規登録・ログイン・出し直し・ログアウトの4つ
- この4つでは、届いたアクセストークンを読まない
  - 古い券が付いていても、断られない

### 1.5 画像の URL

- 返事の `imageUrl`・`iconUrl` は、署名付きURL
  - 画像は S3 に置き、外から直接は見えない
  - 署名付きURLなら、15分だけ読める
  - 15分を過ぎると、S3 が 403 を返す
- URL はサーバーが計算で作る（S3 に1件ずつ聞かない）
  - 一覧の SQL の回数は、画像があっても変わらない
- 画面は、画像が読めなかったら、一覧を読み直して新しい URL をもらう
  - 読み直すのは1分に1回まで
  - ホームは、今出ている範囲のまま読み直す
  - 他の人の新しい投稿は入れない（02 の R-207）
- 画像がないときは null
- URL を作れないとき（鍵を取り直せないなど）も null
  - 1枚のために、一覧の全体を失敗にしないため
  - 作れなかった訳は、サーバーのログに残す

### 1.6 API 仕様書（Swagger UI）

- コードから、API の仕様書（OpenAPI 3）を自動で作る
  - 部品は springdoc-openapi
  - 住所・送る中身・返事の形が、コードと同じになる
- 見る場所（手元の Mac だけ）
  - 画面：http://localhost:8080/swagger-ui/index.html
  - JSON：http://localhost:8080/v3/api-docs
- 開くのは、`./gradlew bootRun` で起動したときだけ
  - `bootRun` が `RAISE_API_DOCS_ENABLED=true` を渡す
  - 開いているときは、ログインなしで見られる
- 初めの値は「閉じる」
  - 公開するとき（`java -jar` で起動）は閉じたまま
  - 閉じているときは、ログインなしで 401
  - ログインしても 404（仕様書はない）
- ほかの API は、仕様書を開いていてもログインが要る
  - ログインなしで使えるのは、1.4 の4つだけ
- 仕様書には、説明の文を付けない
  - 日本語の説明と決まりは、この資料が正
  - 食い違ったら、どちらを直すか決めてから直す
- 仕様書の「Try it out」は、ログインが要る API では 401 になる
  - アクセストークンを入れるボタン（Authorize）は付けていない
- 「Try it out」で登録などを押すと、開発用のデータベースが変わる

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
  - multipart の形が壊れているときも
    「送られた内容の形が正しくありません」
  - 画像を付けるのと外すのを、一緒に頼んだときも
    「画像を付けるのと外すのは、一緒にできません」
- `INVALID_IMAGE`：画像の形式が違う・壊れている
  - 拡張子ではなく、中身の先頭で見分ける
  - 動く WebP と、外枠と中の絵の縦横が違う WebP も
  - 中の絵が2つある WebP、透明度のかたまりが2つ以上ある WebP も
  - 開けなかった訳は、サーバーのログに残す
  - 投稿「画像は JPEG・PNG・WebP を選んでください」
  - アイコン「画像は JPEG・PNG・WebP、5MBまでです」
- `IMAGE_TOO_BIG`：画像の縦か横が4096ピクセルを超える
  - 「画像は縦横4096ピクセルまでです」
  - WebP は、中の絵の縦横も見る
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
  - 投稿の編集・削除で、その投稿がないときも
- `METHOD_NOT_ALLOWED`：その住所では使えない操作

#### 409

- `ALREADY_TAKEN`：メールアドレスかユーザーIDが使われている
  - `fields` に、どちらが使われているかが入る
- `REFRESH_RACED`：ほかの画面が、先に出し直した
  - 少し待って、もう一度出し直せば通る
  - Cookie は消さない

#### 413

- `IMAGE_TOO_LARGE`：画像が5MBを超える
  - 投稿「画像は5MBまでです」
  - アイコン「画像は JPEG・PNG・WebP、5MBまでです」

#### 429

- `TOO_MANY_FAILURES`：ログインの失敗が続いた
  - 15分ほど、正しいパスワードでも入れない

#### 500

- `INTERNAL_ERROR`：サーバーでエラーが起きた
  - 中身はサーバーのログにだけ残す
  - 画像の作り直しの途中の失敗も、これ（INVALID_IMAGE にしない）

#### 503

- `IMAGE_SAVE_FAILED`：画像を S3 に置けなかった
  - 「画像を保存できませんでした。もう一度お試しください」
  - 本文・名前なども保存しない（全部やり直し）
- 次のときも `IMAGE_SAVE_FAILED`
  - 作り直しが混んでいる（サーバー1台につき同時2件。10秒待っても空かない）
  - S3 が返事をしない（置くのは30秒、1回は10秒であきらめる）
- S3 の待ち時間は、画面の待ち時間（画像つきは60秒）より短くしてある
  - ただし、送るのに時間がかかると、画面が先にあきらめることがある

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
    "iconUrl": null,
    "createdAt": "2026-12-24T04:00:00Z"
  },
  "error": null,
  "meta": null
}
```

- `iconUrl`：アイコンの署名付きURL（1.5）。なければ null
  - 登録・ログイン・出し直しの返事の `user` も、同じ形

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

## 4. タイムラインと投稿の API

どれもログインが要る（`Authorization` の見出し）。

決まりは [02 タイムライン](features/02_タイムライン.md) と
[03 投稿](features/03_投稿.md) に書いてある。

N+1 問題を起こさないよう、どの API も SQL の回数が
決まっている（件数で増えない。[DB設計](DB設計.md) の4章）。

### 4.1 投稿1件の形

タイムライン・投稿1件・作成・編集の返事で、同じ形を使う。

```json
{
  "id": 101,
  "author": {
    "id": 2,
    "handle": "jiro",
    "displayName": "次郎",
    "iconUrl": null
  },
  "body": "こんにちは",
  "imageUrl": null,
  "likeCount": 0,
  "commentCount": 0,
  "likedByMe": false,
  "mine": false,
  "createdAt": "2026-12-27T06:00:00Z",
  "editedAt": null
}
```

- `author`：投稿した人
  - `iconUrl`：アイコンの署名付きURL（1.5）。なければ null
  - 今のアイコンが出る（過去の投稿でも）
- `body`：整えたあとの本文（03 の5章）
- `imageUrl`：投稿の画像の署名付きURL（1.5）。なければ null
- `likeCount`：いいねの数（5.1）
- `commentCount`：コメントの数（6.2・6.3）
- `likedByMe`：読んでいる人が、いいねしたか
  - タイムラインを読む SQL の中で、いっしょに読む
- `mine`：自分の投稿か
  - 画面は、これで「…」メニューを出すか決める
- `createdAt`：投稿した時間（UTC）
- `editedAt`：編集した時間。していなければ null

### 4.2 タイムライン：GET /api/timeline

- 検索の部分
  - `tab`：`all`（すべて）か `following`（フォロー中）
  - `cursor`：続きを読むとき。最後に出した投稿の ID
- 新しい順に20件。`cursor` より小さい ID だけ返す
- `following`：自分の投稿と、自分がフォローしている人の投稿
  - SQL 1回で読む（DB設計の 4.2）

成功：200

```json
{
  "success": true,
  "data": {
    "items": [ ],
    "nextCursor": 81
  },
  "error": null,
  "meta": null
}
```

- `items`：投稿の一覧（4.1 の形）
- `nextCursor`：次に送る `cursor`
  - もう続きがないときは null

失敗：

- 400 `BAD_REQUEST`
  - 「タブの種類が正しくありません」
  - 「続きの位置が正しくありません」（1以上の整数でない）

### 4.3 新しい投稿があるか：GET /api/timeline/has-new

- お知らせ（R-212）のために、画面が30秒ごとに呼ぶ
- 検索の部分
  - `tab`：4.2 と同じ
  - `since`：最後に最新を読んだときの、
    いちばん上の投稿の ID
  - 投稿が1件もないときは `since=0`
- `since` より新しい、ほかの人の投稿があるかだけを返す
  - 数えない（あるかどうかだけを調べるので軽い）
  - 自分の投稿は入れない
- `following` は、フォローしている人の投稿だけを見る

成功：200

```json
{
  "success": true,
  "data": { "hasNew": true },
  "error": null,
  "meta": null
}
```

失敗：

- 400 `BAD_REQUEST`
  - 「タブの種類が正しくありません」
  - 「比べる投稿の位置が正しくありません」
    （ない・0以上の整数でない）

### 4.4 投稿する：POST /api/posts

送る中身（画像なし）：

```json
{ "body": "こんにちは" }
```

送る中身（画像あり。`multipart/form-data`）：

- `body`：本文（文字の欄）
- `image`：画像のファイル（1枚。なくてもよい）

- 本文はサーバーでも整える（03 の5章）
- 画像は、サーバーで確かめて作り直す（03 の R-304）
  - JPEG・PNG・WebP だけ。5MB まで。縦横4096ピクセルまで
  - 向きを直し、横1600ピクセルまでに縮め、JPEG にする
  - 位置情報などは、作り直すときに全部消える
  - S3 の `posts/<UUID>.jpg` に置く
- 確かめる順番：本文 → 画像 → S3 に置く → データベース
  - データベースで失敗したら、置いた画像を消す

成功：201（`data` は 4.1 の形）

失敗：

- 400 `VALIDATION_ERROR`（`fields.body` に理由）
  - 「本文は1〜280字で入力してください」
    - 空・空白だけ・見えない文字だけ・281字以上
  - 「本文に使えない文字が入っています」
    - 改行とタブのほかの制御文字
- 400 `INVALID_BODY`（JSON として読めない）
- 400 `INVALID_IMAGE`・`IMAGE_TOO_BIG`（2.3）
- 413 `IMAGE_TOO_LARGE`（5MB を超える）
- 503 `IMAGE_SAVE_FAILED`（S3 に置けない。投稿もしない）

### 4.5 編集する：PUT /api/posts/{id}

- 送る中身は 4.4 と同じ
  - multipart では、`removeImage`（`true`）も送れる
- 画像の扱い
  - `image` を送る：差し替える
  - `removeImage=true` を送る：外す
  - どちらも送らない（JSON も）：今の画像のまま
  - 両方を送る：400 `INVALID_BODY`
- 古い画像は、データベースを直したあとで S3 から消す
  - 消せなくても、編集は成功にする（ログにだけ残す）
- `editedAt` が入る。`createdAt` と並び順は変わらない

成功：200（`data` は 4.1 の形）

失敗：

- 400・413・503：4.4 と同じ
- 403 `FORBIDDEN`：他の人の投稿
  - 「この操作はできません」
- 404 `NOT_FOUND`：その投稿がない
  - 「この投稿は見つかりません。削除された可能性があります」
- 403・404 は、画像を S3 に置く前に確かめる

### 4.6 削除する：DELETE /api/posts/{id}

成功：204（本文なし）

- その投稿のいいねとコメントも、いっしょに消える
- 画像は、データベースから消したあとで S3 から消す
  - 消せなくても、削除は成功にする（ログにだけ残す）

失敗：

- 403・404：4.5 と同じ

### 4.7 投稿1件：GET /api/posts/{id}

- 投稿詳細（S-04）が呼ぶ

成功：200（`data` は 4.1 の形）

失敗：

- 404 `NOT_FOUND`：その投稿がない
  - 「この投稿は見つかりません。削除された可能性があります」

---

## 5. いいねの API

決まりは [04 いいね](features/04_いいね.md) に書いてある。

### 5.1 いいねする：POST /api/posts/{id}/like

- もう押してあっても、エラーにしない（今の数を返す）

成功：200

```json
{
  "success": true,
  "data": { "liked": true, "likeCount": 13 },
  "error": null,
  "meta": null
}
```

- `likeCount`：新しい数（ほかの人のいいねも入る）

失敗：

- 404 `NOT_FOUND`：その投稿がない
  - 「この投稿は削除されました」

### 5.2 取り消す：DELETE /api/posts/{id}/like

- まだ押していなくても、エラーにしない
- 成功：200（`liked` は false）
- 失敗：5.1 と同じ

---

## 6. コメントの API

決まりは [05 コメント](features/05_コメント.md) に書いてある。

### 6.1 コメントの一覧：GET /api/posts/{id}/comments

- 検索の部分
  - `cursor`：続きを読むとき。最後に出したコメントの ID
- 古い順に20件。`cursor` より大きい ID だけ返す

成功：200

```json
{
  "success": true,
  "data": {
    "items": [
      {
        "id": 7,
        "author": {
          "id": 2,
          "handle": "jiro",
          "displayName": "次郎",
          "iconUrl": null
        },
        "body": "いいですね",
        "createdAt": "2026-12-29T03:00:00Z",
        "mine": false
      }
    ],
    "nextCursor": null
  },
  "error": null,
  "meta": null
}
```

- `mine`：自分のコメントか（「…」メニューを出すか）
- `nextCursor`：4.2 と同じ

失敗：

- 400 `BAD_REQUEST`
  - 「続きの位置が正しくありません」
- 404 `NOT_FOUND`：その投稿がない
  - 「この投稿は見つかりません。削除された可能性があります」

### 6.2 コメントを書く：POST /api/posts/{id}/comments

送る中身：

```json
{ "body": "いいですね" }
```

- 本文はサーバーでも整える（投稿と同じ）

成功：201

```json
{
  "success": true,
  "data": {
    "comment": { "id": 8 },
    "commentCount": 3
  },
  "error": null,
  "meta": null
}
```

- `comment`：書いたコメント（6.1 の1件の形）
- `commentCount`：新しい数

失敗：

- 400 `VALIDATION_ERROR`（`fields.body` に理由）
  - 「コメントは1〜280字で入力してください」
  - 「本文に使えない文字が入っています」
- 404：6.1 と同じ

### 6.3 コメントを消す：DELETE /api/comments/{id}

成功：200

```json
{
  "success": true,
  "data": { "commentCount": 2 },
  "error": null,
  "meta": null
}
```

失敗：

- 403 `FORBIDDEN`：他の人のコメント
  - 「この操作はできません」
- 404 `NOT_FOUND`：そのコメントがない
  - 「このコメントは見つかりません」

---

## 7. プロフィールの API

決まりは [06 プロフィール](features/06_プロフィール.md) に書いてある。

住所の `{handle}` は、ユーザーID（@ のあと）。

### 7.1 プロフィール：GET /api/users/{handle}

成功：200

```json
{
  "success": true,
  "data": {
    "user": {
      "id": 2,
      "handle": "hanako",
      "displayName": "花子",
      "bio": "よろしく",
      "iconUrl": "https://…（署名付きURL）",
      "createdAt": "2026-12-24T00:00:00Z"
    },
    "isMe": false,
    "isFollowing": true,
    "followingCount": 12,
    "followerCount": 34,
    "postCount": 5
  },
  "error": null,
  "meta": null
}
```

- `isMe`：自分のプロフィールか
  - true なら「プロフィールを編集」を出す
- `isFollowing`：読んでいる人が、この人をフォローしているか
- 3つの数と `isFollowing` は、SQL 1回で読む（DB設計の 4.8）
- `iconUrl`：アイコンの署名付きURL（1.5）。なければ null

失敗：

- 404 `NOT_FOUND`：その人がいない
  - 「このユーザーは見つかりません」

### 7.2 その人の投稿：GET /api/users/{handle}/posts

- 検索の部分：`cursor`（4.2 と同じ）
- その人の投稿を新しい順に20件
- 返事の形は 4.2 と同じ
- 失敗：404（7.1 と同じ）、400（続きの位置）

### 7.3 自分のプロフィールを直す：PUT /api/users/me

- ログインした本人の行だけを直す
  - 住所で人を指さないので、他の人の分は直せない
- ユーザーIDは受け取らない（送られても使わない）

送る中身（アイコンを変えない）：

```json
{ "displayName": "花子", "bio": "よろしく" }
```

送る中身（アイコンを変える・外す。`multipart/form-data`）：

- `displayName`・`bio`：文字の欄
- `icon`：アイコンの画像のファイル（変えるとき）
- `removeIcon`：`true`（外すとき）

- `displayName`：前後の空白を取る。1〜50字
- `bio`：投稿の本文と同じに整える。160字まで
  - 送らなければ空にする
- アイコンの扱いは、4.5 の画像と同じ
  - `icon` で変える、`removeIcon=true` で外す
  - どちらもなければ、今のアイコンのまま
  - 両方を送る：400 `INVALID_BODY`
- アイコンは、サーバーで確かめて作り直す（06 の R-606）
  - 決まりは 4.4 の画像と同じ
  - 真ん中を正方形に切り取り、400×400 ピクセルにする
  - S3 の `icons/<UUID>.jpg` に置く
- 確かめる順番：名前と自己紹介 → アイコン → S3 → データベース
  - どれかで失敗したら、名前も自己紹介も保存しない
  - データベースで失敗したら、置いたアイコンを消す
- 古いアイコンは、データベースを直したあとで S3 から消す
  - 消せなくても、保存は成功にする（ログにだけ残す）
- 新しいアイコンは、投稿・コメント・一覧・検索の全部に出る
  - どの返事も、そのときのユーザーの行から作るため

成功：200。3.5 と同じ、自分の情報が返る

失敗：

- 400 `VALIDATION_ERROR`（`fields` に項目ごとの理由）
  - 「表示名は1〜50字で入力してください」
  - 「表示名に使えない文字が入っています」
  - 「自己紹介は160字以内で入力してください」
  - 「自己紹介に使えない文字が入っています」
- 400 `INVALID_IMAGE`・`IMAGE_TOO_BIG`・`INVALID_BODY`（2.3）
- 413 `IMAGE_TOO_LARGE`（5MB を超える）
- 503 `IMAGE_SAVE_FAILED`（S3 に置けない）
- 404 `NOT_FOUND`：保存の途中で、自分のユーザーが消えた

---

## 8. フォローの API

決まりは [07 フォロー](features/07_フォロー.md) に書いてある。

### 8.1 フォローする：POST /api/users/{handle}/follow

- もうフォロー中でも、エラーにしない（今の数を返す）
- 2回同時に届いても、1回だけになる
  - 表の重複不可と `ON CONFLICT DO NOTHING`

成功：200

```json
{
  "success": true,
  "data": { "following": true, "followerCount": 35 },
  "error": null,
  "meta": null
}
```

- `followerCount`：相手の新しいフォロワーの数

失敗：

- 404 `NOT_FOUND`：相手がいない
  - 「このユーザーは見つかりません」
- 400 `BAD_REQUEST`：自分
  - 「自分をフォローすることはできません」

### 8.2 やめる：DELETE /api/users/{handle}/follow

- まだフォローしていなくても、エラーにしない
- 成功：200（`following` は false）
- 失敗：8.1 と同じ

### 8.3 一覧：GET /api/users/{handle}/following・followers

- `following`：その人がフォローしている人
- `followers`：その人のフォロワー
- 検索の部分：`cursor`（前の返事の `nextCursor`）
- 新しくフォローした順に20人
- 1人ずつの行は、SQL 1回でまとめて読む（DB設計の 4.7）

成功：200

```json
{
  "success": true,
  "data": {
    "items": [
      {
        "user": {
          "id": 3,
          "handle": "jiro",
          "displayName": "次郎",
          "bio": "",
          "iconUrl": null
        },
        "isMe": false,
        "isFollowing": false
      }
    ],
    "nextCursor": 41
  },
  "error": null,
  "meta": null
}
```

- `isMe`：読んでいる人自身の行か（ボタンを出さない）
- `isFollowing`：読んでいる人が、この人をフォローしているか
- `nextCursor`：次に送る `cursor`
  - フォローの行の番号。もう続きがないときは null

失敗：

- 404 `NOT_FOUND`：その人がいない
- 400 `BAD_REQUEST`：続きの位置が1以上の整数でない

---

## 9. ユーザー検索の API

決まりは [08 ユーザー検索](features/08_ユーザー検索.md) に書いてある。

### 9.1 検索：GET /api/search/users

- 住所を `/api/users/search` にしない
  - ユーザーID「search」の人のプロフィールと、ぶつかるため
- ログインが要る
- 検索の部分
  - `q`：探す言葉（なくてもよい）
  - `offset`：何件目から（なくてもよい。最初は 0）
- 言葉の整え方（08 の5章）
  - 前後の空白を取り、先頭の `@` を1つ取る
  - 大文字と小文字は区別しない
  - `%` `_` `\` は、ふつうの文字として探す
- 20人ずつ。並び順は R-805
- 1人ずつの行は、SQL 1回でまとめて読む（DB設計の 4.9）

成功：200

```json
{
  "success": true,
  "data": {
    "items": [
      {
        "user": {
          "id": 1,
          "handle": "taro",
          "displayName": "太郎",
          "bio": "",
          "iconUrl": null
        },
        "isMe": false,
        "isFollowing": true
      }
    ],
    "nextOffset": 20
  },
  "error": null,
  "meta": null
}
```

- 行の形は、フォローの一覧（8.3）と同じ
- `nextOffset`：次に送る `offset`
  - もう続きがないときは null
  - 続きの位置は1000まで（1000 の次は null）
  - 1000 のときは1001〜1020件目なので、最大1020件
- 次のときは、SQL を使わずに0人を返す
  - 言葉が空（`@` だけ・空白だけも）
  - 言葉に制御文字が入っている
  - `offset` が 1000 より大きい

失敗：

- 400 `BAD_REQUEST`：整えたあとの言葉が51字以上
  - 「50字以内で入力してください」
- 400 `BAD_REQUEST`：`offset` が0以上の整数でない
  - 「続きの位置が正しくありません」
- 401：ログインしていない
- 押しすぎ（429）は、まだ作っていない

---

## 10. 変更履歴

- v0.1（2026-12-24）：認証の5つの API を書いた
- v0.2（2026-12-27）：4章に、タイムラインと投稿の
  5つの API を書いた
- v0.3（2026-12-29）：投稿1件（4.7）、いいね（5章）、
  コメント（6章）の API を足した。4.1 を今の作りに直した
- v0.4（2026-12-29）：プロフィール（7章）とフォロー（8章）の
  API を足した。4.2・4.3 の「フォロー中」を今の作りに直した
- v0.5（2026-12-30）：ユーザー検索（9章）の API を足した
- v0.6（2026-12-31）：9章の続きの上限を「最大1020件」と書き分けた
- v0.7（2026-12-31）：投稿の画像とアイコン画像を足した
  - 画像の送り方（1.2）と URL の決まり（1.5）
  - エラーの記号（2.3 の画像・413・503）
  - 4.4・4.5・4.6・7.3 の画像、`iconUrl`・`imageUrl`
- v0.8（2026-12-31）：点検の指摘を直した
  - 1.5 に、読み直しの範囲と、URL を作れないときの null
  - 2.3 に、動く WebP、混んでいるとき、S3 の待ち時間、
    作り直しの途中の失敗（500）
- v0.9（2027-01-01）：1.6 に、API 仕様書（Swagger UI）を足した
  - 開くのは手元の `bootRun` だけ。公開では閉じる
