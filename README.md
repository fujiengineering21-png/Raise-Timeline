# Raise Timeline

X のような、文字が中心の SNS アプリ。

AIエンジニアコース中級編の課題として、学習のために作る。

---

## 1. いまの状態

- 要件定義が終わった（2026-12-22）
- 画面のモックを作った（2026-12-23。`mock/`）
- 新規登録・ログイン・ログアウトができた（2026-12-24）
  - APIサーバー（`backend/`）と画面（`frontend/`）
- タイムラインと投稿ができた（2026-12-27）
  - 「すべて」のタイムライン（20件ずつ・無限スクロール）
  - 投稿の作成・編集・削除（文字だけ）
  - 新しい投稿のお知らせ（30秒ごとに確かめる）
  - 「フォロー中」は、今は自分の投稿だけが出る
- 次はプロフィール

---

## 2. できること（予定）

- 新規登録・ログイン・ログアウト
- タイムライン
  - 「すべて」と「フォロー中」を切り替える
  - 下まで行くと続きを読む（無限スクロール）
- 投稿
  - 本文は280字まで、画像は1枚まで
  - 自分の投稿の編集と削除
- いいね（数が見える）
- コメント（数が見える）
- プロフィール
  - 表示名・アイコン画像・自己紹介
  - フォロー数・フォロワー数と一覧
- フォローする・やめる
- ユーザー検索（ユーザーIDと表示名）

### 作らないもの

- 表示回数、リツイート
- スマホへの通知

---

## 3. 使う技術

- 画面：React 19・TypeScript 6・Vite 8
- 画面：Tailwind CSS 4・TanStack Query 5
- サーバー：Java 25・Spring Boot 4.1
- ログイン：Spring Security と JWT（期限15分）
  - 期限が切れたら、リフレッシュトークン（7日）で出し直す
- データベースの読み書き：MyBatis
- データベース：PostgreSQL 17
- 画像の置き場所：AWS の S3
- 公開先（未定）：AWS の ALB・EC2・RDS・S3

くわしくは [技術スタック](docs/技術スタック.md)。

---

## 4. 資料

### まず読むもの

- [要件定義書](docs/要件定義書.md)
  - 全体の入口。決めたことの一覧もここ

### 機能

- [機能一覧](docs/features.md)
  - 全機能の一覧と、全体の流れ
- [機能定義書](docs/features/)
  - 機能ごとのルール・入力チェック・エラー

### 設計

- [画面設計](docs/画面設計.md)
- [DB設計](docs/DB設計.md)
- [非機能要件](docs/非機能要件.md)
- [インフラ構成図](docs/インフラ構成図.md)
- [API設計](docs/API設計.md)

### 画面のモック

- [モックの説明](mock/README.md)
  - `mock/index.html` を Chrome で開くと、触れる

---

## 5. フォルダ構成

```text
Raise Timeline/
├─ README.md     この資料
├─ CLAUDE.md     Claude Code が守るルール
├─ .claude/      Claude Code の設定とスキル
├─ docs/         資料
├─ mock/         画面のモック（HTML・CSS・JS）
├─ compose.yaml  データベース（Docker）
├─ backend/      APIサーバー
└─ frontend/     画面
```

---

## 6. 開発のしかた

- イシュー → ブランチ → PR の順で進める
- くわしくは [CLAUDE.md](CLAUDE.md)
- 起動は、データベース → APIサーバー → 画面 の順
  - データベース：`docker compose up -d`（5434）
  - APIサーバー：`cd backend` → `./gradlew bootRun`（8080）
  - 画面：`cd frontend` → `npm run dev`（5173）
  - 開くのは http://localhost:5173
- 点検
  - APIサーバー：`./gradlew check`
  - 画面：`npm run check`

### Claude Code のスキル

- `/start-servers`
  - サーバーを決まったポートで起動・停止する
- `/quality-check`
  - 別の役が、品質と秘密の漏れを点検する

---

## 7. 秘密の扱い

- パスワードや鍵は `.env` に書く
- `.env` は `.gitignore` に入れてあり、
  GitHub には上げない
- このリポジトリは公開なので、
  秘密をコードや資料に書かない
