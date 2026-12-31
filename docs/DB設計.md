# DB設計：Raise Timeline

- 版：v0.8
- 作成日：2026-12-22
- ステータス：たたき台（ユーザーの確認待ち）
- 親ドキュメント：[要件定義書](要件定義書.md)

データベース（PostgreSQL 17）に、何をどう保存するかをまとめる。

---

## 1. 方針

### 1.1 ID

- ID は、自動で増える整数（`bigint`）
  - `likes` だけは ID を持たず、ユーザーと投稿の組を主キーにする
- 新しい投稿ほど ID が大きい
  - タイムラインは ID の大きい順に並べる
  - 続きは「この ID より小さいもの」で読む（カーソル方式）

### 1.2 日時

- `timestamptz`（時差つき）で、世界標準時（UTC）で保存する
- 画面で日本時間に直して出す

### 1.3 いいね数・コメント数（要件定義書の Q14）

- `posts` に `like_count` と `comment_count` を持つ
- いいね・コメントを増やす・減らすときに、
  同じトランザクションで数も ±1 する
  - `UPDATE posts SET like_count = like_count + 1`
  - データベースの中で足すので、同時に押されてもずれない
- 理由：タイムラインを開くたびに数えると、
  投稿が多いほど遅くなる

### 1.4 フォロー数・フォロワー数

- 保存しない。プロフィールを開いたときに数える
- `follows` に索引を付けるので、速く数えられる
- 理由：プロフィールはタイムラインほど開かれない。
  保存しないほうがずれない
- 遅くなったら、`users` に数を持つ形へ変える

### 1.5 削除

- 投稿を消すと、そのいいねとコメントも消える
  - 外部キーの `ON DELETE CASCADE`
- 画像は、データベースの削除が終わってから S3 から消す
  - S3 で消せなくても、削除は成功にする（ログにだけ残す）
- 画像を差し替える・外すときも、古い画像は同じ順で消す
- 退会は作らないので、ユーザーは消さない

### 1.6 画像

- 画像そのものは S3 に置く
- データベースには、S3 の中の名前（キー）だけを保存する
  - 例：`posts/8f3c…e1.jpg`、`icons/2b9a…77.jpg`
  - 名前は UUID。サーバーで JPEG に作り直すので `.jpg`
- 画像の URL は保存しない
  - 返すたびに、キーから署名付きURL（15分）を計算する
  - URL の期限が切れても、データベースは直さなくてよい
- 保存の順番：S3 に置く → データベース
  - データベースで失敗したら、置いた画像を消す
  - S3 につなぐ間は、データベースの取引を開いたままにしない

### 1.7 文字の大小

- メールアドレスは、小文字にそろえて保存する
- ユーザーIDは、小文字しか使えない（入力チェック）

### 1.8 テーブルの作り方

- Flyway で作る（`V1__create_users.sql` など）
- SQL は MyBatis の XML に書く
- 前回の TaskBoard と同じやり方

---

## 2. ER図

```mermaid
erDiagram
    users ||--o{ posts : "投稿する"
    users ||--o{ likes : "いいねする"
    posts ||--o{ likes : "いいねされる"
    users ||--o{ comments : "コメントする"
    posts ||--o{ comments : "コメントされる"
    users ||--o{ follows : "フォローする側"
    users ||--o{ follows : "フォローされる側"
    users ||--o{ refresh_tokens : "ログインの券を持つ"

    users {
        bigint id PK
        varchar handle UK "ユーザーID"
        varchar display_name "表示名"
        varchar email UK
        varchar password_hash
        varchar bio "自己紹介"
        varchar icon_key "S3のキー"
        int failed_login_count
        timestamptz locked_until
        timestamptz created_at
        timestamptz updated_at
    }
    posts {
        bigint id PK
        bigint user_id FK
        varchar body "本文"
        varchar image_key "S3のキー"
        int like_count
        int comment_count
        timestamptz created_at
        timestamptz updated_at
        timestamptz edited_at
    }
    likes {
        bigint user_id PK,FK
        bigint post_id PK,FK
        timestamptz created_at
    }
    comments {
        bigint id PK
        bigint post_id FK
        bigint user_id FK
        varchar body "本文"
        timestamptz created_at
    }
    follows {
        bigint id PK
        bigint follower_id FK "フォローする人"
        bigint followee_id FK "フォローされる人"
        timestamptz created_at
    }
    refresh_tokens {
        bigint id PK
        bigint user_id FK
        uuid family_id "同じログインから続く券"
        varchar token_hash UK "券のSHA-256"
        timestamptz expires_at
        timestamptz used_at
        timestamptz revoked_at
        timestamptz created_at
    }
```


---

## 3. テーブル定義

### 3.1 users（ユーザー）

#### 列

- `id`：bigint、主キー、自動で増える
- `handle`：varchar(15)、必須、重複不可
  - ユーザーID。小文字の英字・数字・`_` で3〜15字
- `display_name`：varchar(50)、必須
- `email`：varchar(254)、必須、重複不可
- `password_hash`：varchar(100)、必須
  - BCrypt で変換したもの
- `bio`：varchar(160)、必須、最初は空の文字
- `icon_key`：varchar(255)、なくてもよい
  - ないときは、人型のアイコンを出す
- `failed_login_count`：int、必須、最初は 0
- `locked_until`：timestamptz、なくてもよい
  - この時刻まではログインできない
- `created_at`：timestamptz、必須
- `updated_at`：timestamptz、必須

#### 決まり（制約）

- `handle` は、正規表現 `^[a-z0-9_]{3,15}$` に合うこと
- `failed_login_count` は 0 以上

#### 索引

- `handle`（重複不可の索引）
- `email`（重複不可の索引）
- 検索用：`handle` と `display_name` に、
  部分一致を速くする索引（pg_trgm の GIN 索引）
  - 作った（2026-12-30。`V6__create_user_search_index.sql`）
  - 名前：`ix_users_handle_trgm`・`ix_users_display_name_trgm`
  - 書き方：`USING gin (handle public.gin_trgm_ops)`
  - `public.` を付けるのは、結合テストが別のスキーマで動くため

---

### 3.2 posts（投稿）

#### 列

- `id`：bigint、主キー、自動で増える
- `user_id`：bigint、必須、`users.id` を指す
- `body`：varchar(280)、必須
- `image_key`：varchar(255)、なくてもよい
- `like_count`：int、必須、最初は 0
- `comment_count`：int、必須、最初は 0
- `created_at`：timestamptz、必須
- `updated_at`：timestamptz、必須
- `edited_at`：timestamptz、なくてもよい
  - 編集したら時刻が入る。入っていれば「編集済み」

#### 決まり（制約）

- `body` は空でないこと
- `like_count` と `comment_count` は 0 以上

#### 索引

- `user_id` と `id`（新しい順）
  - プロフィールの投稿一覧と、「フォロー中」に使う
- 「すべて」は主キー `id` の索引を使う

---

### 3.3 likes（いいね）

#### 列

- `user_id`：bigint、必須、`users.id` を指す
- `post_id`：bigint、必須、`posts.id` を指す
  - 投稿が消えたら、いっしょに消える
- `created_at`：timestamptz、必須

#### 決まり（制約）

- 主キーは `user_id` と `post_id` の組
  - 同じ人が同じ投稿に2回いいねできない

#### 索引

- `post_id`（投稿の削除を速くする）

---

### 3.4 comments（コメント）

#### 列

- `id`：bigint、主キー、自動で増える
- `post_id`：bigint、必須、`posts.id` を指す
  - 投稿が消えたら、いっしょに消える
- `user_id`：bigint、必須、`users.id` を指す
- `body`：varchar(280)、必須
- `created_at`：timestamptz、必須

#### 決まり（制約）

- `body` は空でないこと

#### 索引

- `post_id` と `id`（古い順の一覧に使う）

---

### 3.5 follows（フォロー）

#### 列

- `id`：bigint、主キー、自動で増える
  - 一覧の続きを読むカーソルに使う
- `follower_id`：bigint、必須、`users.id` を指す
  - フォローする人
- `followee_id`：bigint、必須、`users.id` を指す
  - フォローされる人
- `created_at`：timestamptz、必須

#### 決まり（制約）

- `follower_id` と `followee_id` の組は重複不可
  - 同じ人を2回フォローできない
- `follower_id` と `followee_id` は違うこと
  - 自分はフォローできない

#### 索引

- `follower_id` と `id`（フォロー中の一覧と数）
- `followee_id` と `id`（フォロワーの一覧と数）
- 一覧は `id` の大きい順（新しくフォローした順）
- 重複不可の索引は、「フォローしているか」を調べる所にも使う
- 作った：`V5__create_follows.sql`（2026-12-29）
- 退会はまだないので、`ON DELETE CASCADE` は付けていない

---

### 3.6 refresh_tokens（リフレッシュトークン）

アクセストークンを出し直すための券。作ったのは Flyway の V2。

#### 列

- `id`：bigint、主キー、自動で増える
- `user_id`：bigint、必須、`users.id` を指す
  - ユーザーを消すと、券も一緒に消える
- `family_id`：uuid、必須
  - 同じログインから続く券に、同じ値を付ける
  - 盗まれた疑いのときは、家族ごと止める
- `token_hash`：varchar(64)、必須、重複不可
  - 券そのものではなく、SHA-256 を16進数にした値
- `expires_at`：timestamptz、必須
  - 作った時刻から7日
- `used_at`：timestamptz、なくてもよい
  - 出し直しに使った時刻。空なら、まだ使っていない
- `revoked_at`：timestamptz、なくてもよい
  - ログアウトなどで止めた時刻。空なら、止めていない
- `created_at`：timestamptz、必須

#### 決まり（制約）

- `token_hash` は重複不可
- 使用済みにする UPDATE は、
  まだ使っていない・止めていない・期限内の行だけを変える
  - 同時に2回使われても、片方だけが通る

#### 索引

- `token_hash`（重複不可の索引。券を探す）
- `user_id`
- `family_id`（家族ごと止める）

#### まだしていないこと

- 期限切れ・使用済みの古い行は、消さずに残る
- 行が増えてきたら、定期的に消す仕組みを足す

---

## 4. よく使う読み方

### 4.1 「すべて」のタイムライン

- `posts` を `id` の大きい順に20件
- 続きは `id < 前回の最後の id` を付ける

### 4.2 「フォロー中」のタイムライン

- 投稿した人が、次のどちらかの投稿
  - 自分がフォローしている人（`follows`）
  - 自分
- `id` の大きい順に20件
- SQL は1回
  - `p.user_id = 自分 OR p.user_id IN (フォローしている人)`
  - フォローしている人は、副問い合わせで読む
- 新しい投稿があるか（API設計 4.3）も、同じ条件で1回
  - 自分の投稿は数えない

### 4.3 自分がいいねしたか

- タイムラインを読む SQL の中で、いっしょに読む
  - `likes` を LEFT JOIN する
  - 条件は「同じ投稿」かつ「読んでいる人」
  - 付いた行があれば、いいねした（`liked_by_me`）
- 主キーが `user_id` と `post_id` の組なので、
  1件の投稿に付くのは0か1行。件数は増えない
- 投稿1件（詳細・作成・編集の返事）も同じ SQL
- 1件ずつ調べない（N+1 問題を避ける）
- 数は数えない。`posts` の数の列を使う（1.3）

### 4.4 投稿した人の名前とアイコン

- 同じ SQL で、`users` を JOIN して読む
- 20件の投稿でも、SQL は1回
- 画像とアイコンの URL は、読んだキーから計算する
  - 1件ずつ S3 やデータベースに聞かない（N+1 問題を避ける）
  - 20件とも画像つきでも、SQL は1回のまま

### 4.5 コメントの一覧

- `comments` を `id` の小さい順（古い順）に20件
- 続きは `id > 前回の最後の id` を付ける
- 書いた人は `users` を JOIN して、同じ SQL で読む
- 先に、投稿があるかを1回だけ確かめる
- 20件のコメントでも、SQL は2回で変わらない

### 4.6 いいね・コメントを書く・消す

- どれも、SQL の回数は決まっている（件数で増えない）
- いいね（2回）
  - `INSERT … ON CONFLICT DO NOTHING`
  - 入ったら `like_count + 1` にして、新しい数を返す
  - もう押してあれば、今の数を読むだけ
- いいねの取り消し（2回）
  - `DELETE` して、消えたら `like_count - 1`
  - まだ押していなければ、今の数を読むだけ
- コメントを書く（2回）
  - 足したコメントを、書いた人と一緒に返す（1回）
  - `comment_count + 1` にして、新しい数を返す
- コメントを消す（2回）
  - 書いた人を確かめる（1回）
  - 消して、`comment_count - 1` にする（1回）
- 数は、データベースの中で足し引きする
  - 2人が同時に押しても、正しく2増える
- 回数は、テストで数えて見張っている
  - `QueryCountIntegrationTest`

### 4.7 フォロー・フォロワーの一覧

- SQL 1回で、20人分を全部読む
  - 相手の人は `users` を JOIN して読む
- 「自分がフォローしているか」も、同じ SQL で読む
  - `follows` をもう一度 LEFT JOIN する
  - 条件は「読んでいる人がフォローする人」かつ「その行の人」
  - 付いた行があれば、フォローしている
- 組が重複不可なので、1人に付くのは0か1行
  - 件数は増えない（4.3 のいいねと同じ考え方）
- 1人ずつ調べない（N+1 問題を避ける）
  - Java のループの中でも、データベースを読まない
- 先に、その人がいるかを1回だけ確かめる
- 3人でも20人でも、SQL は2回で変わらない
- 続きは `follows.id < 前回の最後の id` を付ける

### 4.8 プロフィールの数

- SQL 1回で読む
  - フォロー数・フォロワー数・投稿の数は、副問い合わせで数える
  - 「フォローしているか」は `EXISTS` で一緒に読む
- 数は保存しない（1.4）
  - どれも、`follows` の2つの索引か、`posts` の索引を使う
- その人の投稿の一覧は、2回
  - その人がいるかを確かめる（1回）
  - 投稿を読む（1回。4.3 と同じ SQL に条件を足す）
- フォローする・やめるは、3回
  - 相手を探す → `INSERT … ON CONFLICT DO NOTHING` か `DELETE`
    → フォロワーの数を数える
- プロフィールを直すのは、1回（`UPDATE … RETURNING`）
  - 投稿・コメントの名前は JOIN で読むので、直せば過去の分も変わる
- アイコンを変える・外すときは、2回
  - 古いアイコンのキーを読んで、行を押さえる（`FOR UPDATE`）
  - 直す（`UPDATE … RETURNING`）
  - 押さえるので、2つの保存が同時でも、古いアイコンを消し忘れない
  - アイコンも JOIN で読むので、過去の投稿のアイコンも変わる
- 投稿の画像を差し替える・外すときも、同じく古いキーを押さえて読む

### 4.9 ユーザー検索（2026-12-30）

- SQL 1回で、20人分を全部読む（08 の R-802〜R-807）
  - `handle LIKE` か `display_name ILIKE` で探す
  - `%` `_` `\` は、`ESCAPE '\'` でふつうの文字にする
- 「自分がフォローしているか」も、同じ SQL で読む
  - 4.7 と同じく、`follows` を LEFT JOIN する
- 並び順（R-805）は `ORDER BY` の CASE で決める
  - ID がぴったり（0）→ ID で始まる（1）→ そのほか（2）
  - 同じ組の中は `handle COLLATE "C"`（文字の番号の順）
- 21人読んで、続きがあるかを決める
  - 続きは `OFFSET`（位置は1000まで。最大1020件）
- 次のときは、SQL を使わない
  - 言葉が空、制御文字が入っている
  - 続きの位置が1000より大きい
- 3人でも20人でも、SQL は1回で変わらない
- 1万人の見本でも、1秒以内（AC-810。結合テストで測る）

---

## 5. 見本データ

- 開発とテストのために、次の量を入れられるようにする
  - ユーザー：1万人
  - 投稿：1万件以上
  - フォロー・いいね・コメント：数万件
- 作り方は、開発環境を作るときに決める

---

## 6. ブラウザに保存するもの

- タイムラインで最後に見ていたタブ（localStorage）
- アクセストークン（JWT）は保存しない
  - 画面のメモリにだけ持つ。読み直すと消える
- リフレッシュトークンは、HttpOnly の Cookie
  - 画面の JavaScript からは読めない
  - データベースには、SHA-256 の値だけを保存する（3.6）

---

## 7. 変更履歴

- v0.1（2026-12-22）：たたき台を作成
- v0.2（2026-12-24）：JWT にしたので、セッションの表（3.6）を消した
- v0.3（2026-12-24）：refresh_tokens の表（3.6）を足した
- v0.4（2026-12-29）：4.3 を JOIN で読む形に直し、4.5・4.6 を足した
- v0.5（2026-12-29）：follows の表を作った（3.5）。
  4.2 に SQL の形を足し、4.7・4.8 を足した
- v0.6（2026-12-30）：検索用の索引を作った（3.1）。4.9 を足した
- v0.7（2026-12-31）：4.9 の続きの上限を「最大1020件」と書き分けた
- v0.8（2026-12-31）：投稿の画像とアイコン画像を作った形に直した
  - 1.5・1.6（キーは `.jpg`、URL は保存しない、消す順番）
  - 4.4・4.8（URL は計算、アイコンを変えるときは SQL 2回）
