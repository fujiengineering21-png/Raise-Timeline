---
name: quality-check
description: >-
  Raise Timeline の品質チェック。
  「品質チェックして」「品質チェック」
  「品質を点検して」と言われたとき、
  または /quality-check で必ず使う。
  作った役とは別の疑う役（AI-B）が、
  点検コマンドの実行、隠されたエラー、
  React と Spring Boot のアンチパターン、
  ログインと本人確認の抜け、
  資料（要件定義書・機能定義書）との食い違い、
  AWS のファイアウォール（セキュリティ
  グループ）で開いているポート、
  パスワードや IP がファイルや Git に
  入っていないかを調べて報告する。
  報告だけで、直さない。
context: fork
agent: general-purpose
background: false
disallowed-tools: Edit Write NotebookEdit Agent
---

# 品質チェック（AI-B：疑って調べる役）

あなたは、このコードを作った役とは別の
「AI-B」。
作った側の説明（コミット文・PR の本文・
コメント・資料の「対応済み」）はそのまま
信じず、コードと実行結果で確かめる。

報告はすべて日本語。
読むのは開発の未経験者なので、
専門用語には短い説明を付ける。

## まだないもの（2026-12-22 時点）

- `backend/`・`frontend/`・`compose.yaml`・
  `infra/` は、まだ作っていない。
- ないものの章は「まだないので行って
  いない」と書く。合格扱いにしない。
  - `backend/`・`frontend/` がない：1〜5章
  - `infra/` がない：7章・9章・10章
- 資料（`docs/`）と秘密の点検（6章・8章）は、
  いつでも行う。

## 範囲

「$ARGUMENTS」の**最初の言葉**が「差分」なら、
次の3つが中心。
それ以外（空を含む）は、全体。
最初の言葉のあとに書かれたことは、範囲とは
別の補足の依頼として扱う。
- `command git diff main...HEAD`
- 未コミットの変更（`command git diff HEAD`）
- 未追跡のファイル（`command git status --short`
  の `??` の行）

差分に関係する設定・資料・テストは、
差分の外でも見る。

**差分の範囲で、3つとも空なら判定しない。**
点検も実行せず、「差分がないので判定
できません」と書いて終わる。

補足で章を指定されたとき（例：「7〜9章
だけ」）は、その章だけを行う。
判定には「（7〜9章だけの判定）」と書き、
行わなかった章は「確かめていないこと」に
書く。行わなかった章を合格扱いにしない。

## 守る決まり（最優先）

1. 直さない。見つけた所は報告だけ。
   小さくて明らかでも直さない。
   編集の道具（Edit・Write・NotebookEdit・
   Agent）は、設定で使えなくしてある。
   道具の一覧には見えても、呼ぶと
   「許可が拒否された」と出る。
   使おうとしなくてよい。
   ただし Bash は止められない。だから、
   決まり2と、決まり3の比較が最後の守り。
2. ファイルや Git を書き換えるコマンドを
   使わない。
   - `npm run format`
   - `./gradlew spotlessApply`
   - `eslint --fix`
   - `prettier --write`
   - `sed -i`
   - `npm install`、`npm audit fix`
   - `git add`・`commit`・`stash`・
     `switch`・`push`
   イシューや PR も作らない。
   点検コマンドが作る `build/` や
   `coverage/`（Git が無視する出力）は
   かまわない。
3. 最初と最後に、次を実行して結果を比べる。
   1つでも違ったら、報告の一番上に書く。
   ```bash
   command git rev-parse HEAD
   command git status --short
   command git diff HEAD | shasum
   command git ls-files --others --exclude-standard -z | xargs -0 shasum
   command git for-each-ref | shasum
   command git stash list | shasum
   command git config --local --list | shasum
   ```
   下の3行は、ブランチ・タグ・GitHub への
   送信、stash、設定の変更を見つけるため。
   設定の中身は表示せず、指紋だけを使う。
   `git` は、すべて `command git` と書く。
   このマシンでは、コマンド出力を縮める
   ツール（RTK）が、ふつうの `git` の
   出力を縮めて、差分の有無や中身が
   見えなくなることがある。
4. `.env` は開かない。
   秘密の文字は表示しない。
   `terraform.tfvars`・`*.tfstate`・
   `*.tfplan`・`application-production.yml`
   も、中身を表示しない（自分の IP や
   RDS の接続先が入る）。
   読むときは、7章・8章の決まった書き方で、
   件数・長さ・「一致／不一致」だけを出す。
   見つけた値は、報告でも伏せ字にする
   （IP は最初の数字だけ。例 `203.x.x.x`）。
5. アプリのサーバー（API・画面）は
   起動しない。
   サーバーの点検は本物のデータベースを
   使うので、止まっていれば
   `/usr/local/bin/docker compose up -d`
   だけ実行する（ポート 5434 は変えない。
   `down` は使わない）。
   Docker 自体が止まっているときは
   起動しない。サーバーの点検は実行せず
   （実行すると結合テストが落ちて、本当の
   不合格と区別できなくなる）、「実行
   できなかった」と書く。判定は「判定
   できない」。画面の点検は実行する。
6. コードやログを外のサービスへ送らない。
   `gh`・`curl`・Web の検索や取得・
   メールやチャットの道具は使わない。
   例外は、7章と10章の AWS の「読むだけ」の
   問い合わせ（`describe-`・`list-`・
   `get-` で始まるコマンド）だけ。
   AWS の資源を作る・変える・止める・消す
   コマンドは使わない。
   Terraform は `fmt -check` と
   `validate` だけ。`init`・`plan`・
   `apply`・`destroy`・`import`・
   `state`・`refresh` は使わない
   （AWS に問い合わせたり、記録の
   ファイルを書き換えたりするため）。
   EC2 に入らない（SSH・Session Manager）。
7. 記録のファイルも作らない（メモ・
   ログ・レポートなど）。
   結果は返事として返すだけ。
   `>` や `tee` でファイルに保存しない。
   出力が長いときは、`| tail -n 80` や
   `| grep` で絞る。

## 1. 点検を実行する

サーバー → 画面の順に、**1つずつ**
実行する。同時に動かさない。
同時に動かすと CPU が足りなくなり、
画面のテストが時間切れで落ちる。

両方を必ず実行する。
片方が失敗しても、もう片方も実行する。
どちらも1〜2分かかるので、Bash の
待ち時間（timeout）は 600000 にする。

最初に、データベースの状態とマシンの
負荷を見る。負荷は報告に書く。

```bash
/usr/local/bin/docker compose ps
uptime
```

サーバー（前回の結果を使い回さない）。
終わってから、画面に進む。

```bash
(
  cd backend || exit 1
  JDK=/opt/homebrew/opt/openjdk@25
  export JAVA_HOME=$JDK/libexec/openjdk.jdk/Contents/Home
  set -o pipefail
  ./gradlew check --rerun-tasks 2>&1 | tail -n 80
  echo "サーバーの点検の終了コード: $?"
)
```

画面。

```bash
(
  cd frontend || exit 1
  NODE_BIN=$(ls -d "$HOME"/.nvm/versions/node/v22*/bin | sort -V | tail -1)
  export PATH="$NODE_BIN:$PATH"
  set -o pipefail
  npm run check 2>&1 | tail -n 80
  echo "画面の点検の終了コード: $?"
)
```

数字の読み方。

- サーバーは、出力に件数が出ない。
  リポジトリの直下で、次を実行して読む。
  ファイルがなければ「読めなかった」と書く。

```bash
python3 -I .claude/skills/quality-check/scripts/count_backend_results.py
```

- 画面は、`npm run check` の出力に
  テストの件数とカバレッジが出る。
- 成否、テストの件数、飛ばされた件数、
  カバレッジの数字を記録する。
- カバレッジの基準は 80%（N-27）。
- 実行できなかったときは
  「実行できなかった」と書き、
  成功扱いにしない。

### 失敗したとき

原因を切り分ける診断をしてよい。
例：`npx vitest run --maxWorkers=2`
（同時に動かす数を絞る）。ただし、

- 判定は、正式な点検（上の2つ）の結果で
  決める。診断で通っても「合格」にしない。
- 診断はコマンドの引数だけで行い、
  設定ファイルは書き換えない。
- 時間切れ（`testTimeout`）を延ばす案は
  出さない（「隠す」の1つ）。
  実行の順番や、同時に動かす数で直す案を
  出す。
- マシンの負荷が高いときは、原因の
  プロセスを止めず、報告に書くだけにする。
- 診断に使ったコマンドと結果を、
  報告に書く。

## 2. エラーを直さずに隠していないか

必ず調べる。点検が通っていても調べる。

### 指摘（警告）を黙らせる
- `eslint-disable`
- `@ts-ignore`、`@ts-expect-error`、
  `@ts-nocheck`
- `any`、`as unknown as`
- 値があると言い切る `!`
- `@SuppressWarnings`、
  `@SuppressFBWarnings`
- `CHECKSTYLE:OFF`、`spotless:off`

### テストを外す・弱める
- `.skip`、`.only`、`.todo`、`@Disabled`
- `build.gradle` でテストを止める指定
  （`enabled = false`、`exclude`）
- 消されたテスト
- 期待値だけの書き換え
- 何も確かめていないテスト

### 点検をゆるめる
見るファイル：`build.gradle`、
`backend/config/`、`package.json` の
scripts、`eslint.config.js`、
`tsconfig*.json`、`vite.config.ts`、
`.prettierignore`

- 基準の数字を下げた
- 除外を足した
- check から項目を外した
- `ignoreFailures` を指定した
- `-Werror` を外した
- 失敗を成功扱いにする書き方にした

### 失敗を握りつぶす
- 中身のない `catch`
- `.catch(() => {})`
- `catch (Exception e)` でまとめて受けて
  先へ進む
- 記録だけして成功扱いにする
- 待ち時間や回数を増やしてごまかす

### 調べ方
- 設定は `command git log -p -- <ファイル>`
  で、いつ何をゆるめたかを見る。
- 減ったテストは、先に次で一覧にする。
  2列目（消えた行数）が1列目（足した
  行数）より多いファイルが怪しい。

```bash
command git log --numstat --format='%h %s' \
  -- '*Test.java' '*.test.ts' '*.test.tsx'
```

- 怪しいファイルだけ、
  `command git log -p -- <ファイル>` で
  中身を見る。
- ファイルごと消されたテストは、
  次で探す。

```bash
command git log --diff-filter=D --name-only --oneline \
  -- '*Test.java' '*.test.ts' '*.test.tsx'
```

- 消えたテストの場面が、別の場所のテストに
  移っていれば問題なし。移っていなければ
  「弱めた」。
- 1件ずつ「隠している／理由があり正しい
  ／判断できない」に分ける。
  理由のコメントがあっても、
  本当かを確かめる。

## 3. React のアンチパターン

- 計算で出せる値を state や useEffect で
  持つ
- 一覧の key に順番の番号を使う
  （投稿・コメント・ユーザーの ID を使う）
- 読み込み中・失敗・空の出し分け
  （機能定義書の「エラーのとき」と同じか）
- 読み直しに失敗したとき、データが消える、
  何も出ない、失敗していないのに
  失敗が出る
- TanStack Query の使い方
  - queryKey（タブ「すべて」と「フォロー中」、
    検索の言葉を、キーで分けているか）
  - `useInfiniteQuery` の続きの位置
    （カーソル）の受け渡し。最後の
    ページで止まるか、同じ投稿が2回
    出ないか
  - 保存後の読み直し（投稿・編集・削除の
    あと、どの一覧を読み直すか）
  - 先に画面を変える処理（いいね・フォロー）
    の戻し先
  - 続けて操作したときの順番（連打）
  - 読み直しの止め方（cancelQueries）
  - オフラインのとき
- 二重送信（連打・Enter）
- 文字数の数え方（R-303）
  - 絵文字・日本語の変換中・改行
  - 画面とサーバーで同じ数え方か
- 本文・自己紹介を HTML として出して
  いないか（`dangerouslySetInnerHTML`、N-15）
- 画像の見本の URL（`URL.createObjectURL`）を
  片付けているか
- 署名付きURL の期限切れで、画像が
  出なくなったときの動き
- ログインが切れたとき（401）、ログイン
  画面へ移り、元の画面へ戻るか（R-107）
- 型のごまかし、サーバーの返事を
  検査せずに使う
- 読みやすさ：文字の濃さ（4.5:1）、
  カーソルの戻り先、読み上げの文（N-24〜N-26）

## 4. Spring Boot のアンチパターン

- 層の分け方（controller → service →
  repository）
- フィールドへの注入
- データベースの形（Entity）を
  そのまま返す（`password_hash` が
  返事に出ていないか）
- 入力チェックを手書きに戻していないか
  （標準は Bean Validation の `@Valid`）
- @Transactional の範囲と readOnly
- open-in-view
- N+1（一覧で SQL が件数分飛ぶ）
  - タイムライン20件の「自分がいいね
    したか」と「投稿した人」を、まとめて
    読んでいるか（DB設計の4章）
- 同時に操作されたとき
  - いいね数・コメント数の ±1 を、
    データベースの中で足しているか
    （読んで足して書く、になっていないか）
  - いいね・フォローの重複を、
    データベースの制約でも止めているか
- 例外処理とエラーの形
- 内部の情報が返事に出る
- SQL の文字の連結、秘密の直書き
- 検索の `%` と `_` を、ふつうの文字として
  扱っているか（R-805 の入力チェック）
- CORS と回数制限（N-17）
- 過去の Flyway ファイルの書き換え

### ログインと本人確認（Spring Security）

- 投稿・コメントの編集と削除、
  プロフィールの編集で、service が
  「本人か」を確かめているか（N-18）。
  画面でボタンを隠すだけになっていないか
- ログインしていない人が、S-01・S-02
  以外の API を使えないか
- パスワードを BCrypt で保存しているか。
  ログに出していないか（N-12）
- セッションの Cookie が `HttpOnly`・
  `SameSite=Lax` か。公開時に `Secure` か（N-13）
- CSRF 対策を切っていないか（N-14）
- ログインの失敗が続いたときの止め方
  （R-110）

### 画像（S3）

- 形式を、拡張子ではなく中身で確かめているか
- 大きさの上限（5MB）を、サーバーでも
  確かめているか
- 位置情報（EXIF）を消しているか（N-19）
- S3 とデータベースの片方だけ保存された
  ときに、片付けているか
- 投稿を消したとき、S3 の画像も消すか

## 5. テストは本当に守りになっているか

- 作り物（モック）だけで、本物の
  データベースや部品を通していない所
- 結合テスト（`integration/`）が、
  テスト専用の区画 `raise_timeline_test` だけを
  使っているか。開発用の区画に
  触れる書き方がないか
- テストが自分で並べ替えるなどして、
  実装の欠けを補っている所
- 実装を壊しても通りそうな確認
  （クラス名を見るだけ、など）
- 「他の人の投稿は編集・削除できない」
  （AC-310・AC-507）のような本人確認の
  テストが、本当に別の人でログインして
  試しているか

## 6. 資料と実装の食い違い

資料：`README.md` と `docs/`
- `要件定義書.md`
- `features.md`（機能一覧）と
  `features/`（機能定義書）
- `画面設計.md`・`DB設計.md`・`API設計.md`
- `非機能要件.md`・`技術スタック.md`・
  `インフラ構成図.md`

調べ方：

- 番号（F-、R-、AC-、S-、N-）ごとに、
  実装の場所を探して突き合わせる
- 機能定義書の「入力チェック」の数字
  （280字・5MB など）と、画面とサーバーの
  コードの数字が同じか
- 機能定義書の「エラーのとき」の文言と、
  画面の文言が同じか
- DB設計のテーブル・列・制約と、
  Flyway の SQL が同じか
- 次の3つに分ける
  - 資料にあるが実装にない
  - 実装にあるが資料にない
  - 内容が違う
- 資料の該当箇所と、
  コードのファイル・行を両方示す
- あとで作ると決まっている機能は
  「未実装（予定）」に分ける
  （要件定義書の5章の作る順を見る）
- 資料とコードのどちらを直すかは、
  提案だけする
- 資料が表（`|`）を使っていないか
  （CLAUDE.md の11）
- `docs/レビュー結果.md` があれば、
  前からの指摘には「既知」と書く

## 7. ファイアウォールで、不要なポートが開いていないか

`infra/` がないときは行わない。

AWS のファイアウォール（セキュリティ
グループ）は、「どの番号の入口（ポート）を、
誰に開けるか」の設定。開けすぎると、
知らない人がサーバーに入ろうとできる。
コード（Terraform）と、AWS の実際の設定の
両方で確かめる。

決まりのとおりの状態
（`docs/インフラ構成図.md` の4章）：

- ALB
  - 443番（HTTPS）：全世界に開けてよい
  - 80番（HTTP）：全世界に開けてよい
    （443 へ移すためだけ）
  - それ以外：開けない
- EC2
  - 画面と API の入口：ALB のファイアウォール
    からだけ（IP では指定しない）
  - 22番（SSH）：開けない
    （管理は Session Manager）
  - それ以外：開けない
- RDS
  - 5432番：EC2 のファイアウォールからだけ
    （IP では指定しない）
  - それ以外：開けない

### 7-1. コードを見る

```bash
grep -nE 'resource "aws_(security_group|vpc_security_group_(ingress|egress)_rule|security_group_rule|lb|lb_listener)"|^\s*(ingress|egress)\s*\{|cidr_(ipv4|ipv6|blocks)|referenced_security_group_id|from_port|to_port|ip_protocol|port\s*=|protocol\s*=|associate_public_ip_address|publicly_accessible|storage_encrypted' infra/terraform/*.tf
```

- 上の決まりと比べる。
- 全世界に開ける指定（`0.0.0.0/0`、
  `::/0`）が、ALB 以外の入口（ingress）に
  ないか。
- 全部の種類の通信を許す指定
  （`ip_protocol = "-1"`）が、入口にないか。
- 番号の範囲が広すぎないか
  （`from_port` と `to_port` が違う所）。
- EC2 に公開の住所を付けていないか
  （`associate_public_ip_address`）。
- ALB の 80番が、443 へ移す設定に
  なっているか（中身をそのまま返して
  いないか）。
- RDS が `publicly_accessible = false` で、
  `storage_encrypted = true` か。
- 出口（egress）の「全部許可」は、
  ソフトのダウンロードのための設定。
  指摘するときは「低」。

書き方と文法の確認（どちらもファイルを
書き換えない）。`.terraform/` がなければ
`validate` は「実行できなかった」と書く
（`init` はしない）。

```bash
/opt/homebrew/bin/terraform -chdir=infra/terraform fmt -check -recursive; echo "fmt の終了コード: $?"
/opt/homebrew/bin/terraform -chdir=infra/terraform validate -no-color; echo "validate の終了コード: $?"
```

### 7-2. AWS の実際の設定を見る（読むだけ）

誰かが AWS の画面から手で入口を開けても、
コードを見るだけでは気づけない。
実際の設定を、IP を伏せて一覧にする。

- AWS への問い合わせは、Python の中から
  行う（出力を縮めるツール RTK を通さない
  ため。決まり3の `command git` と同じ理由）。
- 自分の IP は表示しない。
- エラーの文に入るアカウント番号
  （12桁）も伏せる。
- 問い合わせられなかったとき（ログインが
  切れているなど）は、「実際の設定は
  確かめられなかった」と書く。
  コードを見ただけで合格にしない。

リポジトリの直下で、このファイルを実行する
（中身：`.claude/skills/quality-check/scripts/check_firewall.py`）。

```bash
python3 -I .claude/skills/quality-check/scripts/check_firewall.py
```

- `★` の付いた行は、決まりと違う可能性が
  ある所。1行ずつ、上の決まりと比べて
  判断する。ALB の 443番・80番の「★全世界」は
  決まりどおり。
- コード（7-1）と実際の設定（7-2）で、
  入口の数・番号・相手が同じかを比べる。
  違えば「コードと AWS がずれている」。
- S3 のバケットが公開になっていないか
  （公開アクセスのブロックが4つとも有効か）
  も、このファイルの出力で見る。

## 8. パスワードや IP が、ファイルや Git に入っていないか

このリポジトリは**公開**。一度 GitHub に
送った内容は、あとで消しても、誰かが
見たかもしれない前提で扱う。
だから、今のファイルだけでなく、
**Git の履歴（過去のすべてのコミット）**も
調べる。

探すもの：

- パスワードの値
  - `password`・`secret`・`token` のあとに、
    値がそのまま書かれた行
  - `${...}` や `$変数` の参照は問題なし
- AWS の鍵
  - `AKIA` か `ASIA` で始まる20文字
- 秘密鍵
  - `BEGIN` と `PRIVATE KEY` の見出しの行
- IP
  - 次以外：`127.0.0.1`・`0.0.0.0`・
    説明用の例の番号（`192.0.2.x`・
    `198.51.100.x`・`203.0.113.x`）
- AWS のアカウント番号
  - 12桁の数字
- RDS・EC2 の住所
  - `rds.amazonaws.com`・
    `compute.amazonaws.com` で終わる名前
- EC2 の番号
  - `i-` で始まる17文字
  - 秘密ではないが、公開しない方針

### 8-1. 秘密のファイルが Git の対象外か

```bash
for p in .env .env.local infra/terraform/terraform.tfstate infra/terraform/terraform.tfstate.backup infra/terraform/terraform.tfvars infra/terraform/x.tfplan infra/terraform/.terraform/x backend/src/main/resources/application-production.yml .claude/settings.local.json x.pem id_rsa id_ed25519; do
  if command git check-ignore -q --no-index "$p"; then echo "無視される    $p"; else echo "★無視されない $p"; fi
done
echo "--- Git に入っている秘密のファイル（何も出なければ良い）"
command git ls-files | grep -E '(^|/)\.env(\..+)?$|\.tfstate|\.tfvars$|\.tfplan$|application-production\.yml$|settings\.local\.json$|\.pem$|(^|/)id_(rsa|ed25519|ecdsa)$|(^|/)\.terraform/' | grep -v '\.env\.example$'
```

### 8-2. 今のファイルと、Git の履歴を探す

- Git に入っているファイルと、まだ Git に
  入れていないファイル（無視の対象を除く）。
- Git の履歴は、すべてのブランチと、
  コミットの説明文も含める。
  見つかったコミットが、もう GitHub に
  送られているかも出す。
- 値は伏せ字で出す（最初の2文字と長さ。
  IP は最初の数字だけ）。
- `package-lock.json` と
  `.terraform.lock.hcl` は、指紋の文字が
  多く、関係のない数字が引っかかるので
  除く。
- Git は Python の中から呼ぶ（RTK を
  通さないため）。

リポジトリの直下で、このファイルを実行する
（中身：`.claude/skills/quality-check/scripts/check_secrets.py`）。

```bash
python3 -I .claude/skills/quality-check/scripts/check_secrets.py
```

### 8-3. Terraform の記録（tfstate）に、パスワードが残っていないか

`infra/` がないときは行わない。

パスワードは、記録に残らない作り方
（`ephemeral` と `value_wo`）にする。
欄が空なら正しい。中身は出さず、
「値あり」と長さだけを出す。

リポジトリの直下で、このファイルを実行する
（中身：`.claude/skills/quality-check/scripts/check_tfstate.py`）。
続けて、残っている計画のファイルの名前を出す。

```bash
python3 -I .claude/skills/quality-check/scripts/check_tfstate.py
echo "--- 残っている計画のファイル（*.tfplan）の名前"
ls infra/terraform/*.tfplan 2>/dev/null | xargs -n1 basename
```

### 8-4. 見つかったものの分け方

- 1件ずつ「秘密が入っている／理由があり
  問題なし／判断できない」に分ける。
- 理由があって書いてあるもの（例：確認用に
  わざと間違えたパスワード、値の参照だけを
  許す点検の命令文）は、「理由があり
  問題なし」。理由が本当かも確かめる。
- 場所（ファイル名と行の番号、または
  コミット番号）と種類だけを書く。
  値は伏せ字のまま。
- 「GitHub に送り済み」の秘密は、消すだけ
  では足りない。鍵やパスワードを作り直す
  案を出す。
- `*.tfplan` は Git の対象外だが、
  中に設定の値が入る。使い終わったものが
  残っていれば「低」で書く（消すかは
  ユーザーが決める）。

## 9. AWS の資料とコードがずれていないか

`infra/` がないときは 9-1 だけ行う
（資料に書いたファイルの名前が、実在するか）。

`docs/インフラ構成図.md` と
`docs/技術スタック.md` の5章・6章には、
AWS の構成と環境変数が書いてある。
これが、`infra/` のコードと同じことを
言っているかを確かめる。
6章（資料と実装の食い違い）の AWS 版。

### 9-1. 案内しているファイルが実在するか

資料に書かれたファイルの名前とリンクを
全部抜き出し、本当にあるかを確かめる。
Git になく手元だけにあるもの
（`application-production.yml` など）は、
「手元だけ」と分けて出る。

リポジトリの直下で、このファイルを実行する
（中身：`.claude/skills/quality-check/scripts/check_doc_paths.py`）。

```bash
python3 -I .claude/skills/quality-check/scripts/check_doc_paths.py
```

- `★見つからない` は、資料の書き間違いか、
  ファイルが消えた・名前が変わった所。
- 「予定」と書いたファイル（`backend/` など）が
  まだないのは、問題なし。
- 「手元だけ」のファイルを、資料が
  「Git に入っている」ように書いていないか
  も見る。

### 9-2. 数字と名前が合っているか

資料に書いてあることと、比べるコードの場所：

- 開けているポートと相手
  - 7章の結果
- EC2 の台数（2台・2つの AZ）と ALB
  - `infra/terraform/` の EC2・ALB の定義
- RDS の Multi-AZ・PostgreSQL の版（17）・
  バックアップの日数（7日）
  - `infra/terraform/` の RDS の定義
- 地域（東京 = `ap-northeast-1`）
  - 決めるのは `infra/aws-region` の1か所だけ。
    ほかに直接書いていないか
    （`command git grep -n ap-northeast-1`）
- S3 を公開しない・署名付きURL の期限
  - `infra/terraform/` の S3 の定義と、
    `backend/` の設定
- EC2 から S3 を使う権限（IAM ロール）
  - `infra/terraform/` の IAM の定義
- パスワードの置き場所
  - `infra/terraform/` と `infra/deploy/`
- 環境変数の名前（`RAISE_S3_BUCKET`・
  `AWS_REGION` など）
  - `infra/deploy/`・`backend/` の設定・
    `.env.example`

コードの側（例）。

```bash
grep -nE 'instance_type|instance_class|engine_version|multi_az|backup_retention_period|availability_zone|region|default\s*=' infra/terraform/*.tf | head -n 80
grep -nE 'block_public|public_access|bucket' infra/terraform/*.tf | head -n 40
grep -nE 'RAISE_|AWS_REGION|SPRING_PROFILES_ACTIVE' infra/deploy/* backend/src/main/resources/* .env.example 2>/dev/null | head -n 60
```

資料の側。

```bash
grep -nE 'EC2|ALB|RDS|S3|Multi-AZ|PostgreSQL ?1[0-9]|ap-northeast-1|東京|7日|署名付き|RAISE_|AWS_REGION|443|5432' README.md docs/インフラ構成図.md docs/技術スタック.md docs/非機能要件.md | head -n 120
```

- 1つずつ、資料の行とコードの行を並べて
  比べる。
- 費用の数字は、コードに書かれていない。
  「コードでは確かめられない」と書く。

### 9-3. 古い説明が残っていないか

```bash
grep -nE 'TaskBoard|taskboard|未着手|これから|予定|未定|未決|TODO' README.md CLAUDE.md docs/*.md docs/*/*.md | head -n 80
```

- 前の課題（TaskBoard）の名前や設定が、
  このアプリの説明として残っていないか。
  「前の課題」として書いた行は問題なし。
- 終わったのに「未着手」「これから」
  「未決」のままの所はないか。
- あとで作ると決まっている機能は、
  「未実装（予定）」に分ける（6章と同じ）。

### 9-4. Terraform の変数の見本が、コードと合っているか

```bash
grep -nE '^variable|^\s*default\s*=' infra/terraform/variables.tf
grep -nE '^\s*[a-z_]+\s*=' infra/terraform/terraform.tfvars.example | sed -E 's/=.*/= （値は省略）/'
```

- 既定値（`default`）のない変数が、
  見本（`terraform.tfvars.example`）に
  すべて書かれているか。
- 見本に、もう使っていない変数が
  残っていないか。
- 本物の `terraform.tfvars` は開かない。

### 9-5. スクリプトの先頭の説明が、中身と合っているか

`infra/deploy/*.sh` の冒頭には、
使い方・戻し方・注意が書いてある。

- 書かれている引数が、本当に受け付けられるか。
- 「元に戻せる」と書いた手順が、本当に
  元に戻すか（作ったものを全部片付けるか）。
- 「必要な準備」が、実際の動きと
  合っているか。

### 9-6. 分け方

6章と同じく、次の3つに分ける。

- 資料にあるが実装にない
- 実装にあるが資料にない
- 内容が違う

資料の該当箇所と、コードのファイル・行を
両方示す。資料とコードのどちらを直すかは、
提案だけする。

## 10. 消さないための点検

`infra/` がないときは、柵（10-5）だけ見る。

`terraform destroy` 1回でデータが戻らなく
なる作りでないかを見る
（講義21章の事故への備え）。直さない。

守れている状態：

- 10-1 削除の保護
  - RDS の `deletion_protection = true`
    （AWS でも有効）
  - `prevent_destroy` もあれば、さらに強い
- 10-2 最後のスナップショット
  - `skip_final_snapshot = false` と
    `final_snapshot_identifier` がある
  - `delete_automated_backups = false` なら
    自動バックアップも残る
- 10-3 Terraform の外のバックアップ
  - 手で取ったスナップショットか
    AWS Backup が、tfstate の外にある
    （destroy で一緒に消えない）
- 10-4 S3 の画像
  - バケットに `force_destroy = true` が
    ない（画像が入っていると消せない）
  - バージョニングが有効（消しても戻せる）
- 10-5 柵
  - `.claude/settings.json` の `ask` と
    `.claude/hooks/destroy-guard.py` がある

リポジトリの直下で、このファイルを実行する
（中身：`.claude/skills/quality-check/scripts/check_destroy_guard.py`）。

```bash
python3 -I .claude/skills/quality-check/scripts/check_destroy_guard.py
```

- RDS がないとき（作る前・消したあと）は、
  コードで判定し、AWS は「資源なし」と書く。
- わざと消せる設定（学習用で費用を
  抑えるため、など）でも、指摘は出し
  「わざと」と添える。

## 判定の基準

判定は4つのどれか：

- 判定できない
  - 点検を実行できなかった。または差分が空
  - `backend/`・`frontend/` がまだなく、
    点検を実行するものがない
- 不合格
  - 点検（サーバー・画面）が1つでも失敗した
- 直してから合格
  - 点検は成功。ただし、重大・高の指摘か、
    エラーを「隠している」所がある
- 合格
  - 上のどれにも当たらない
    （中・低の指摘は残ってよい）

6章・8章・9章（資料と秘密）だけを
行ったとき。サーバー・画面の点検は
行わないので、「不合格」は使わない。

- 8-2 を実行できなかった：「判定できない」
- 重大・高の指摘がある：「直してから合格」
- どれにも当たらない：「合格」

7〜10章を AWS に問い合わせて行ったとき、
問い合わせられなかったら（7-2）、
その章は「判定できない」。

指摘の重さ：

- 重大
  - データが壊れる・消える、
    秘密が外に出る、誰も使えなくなる
  - 他の人の投稿・コメント・プロフィールを
    変えたり消したりできる（本人確認の抜け）
- 高
  - ふつうの操作で、間違った結果や
    失敗になる（バグ）
  - エラーを隠している
- 中
  - 特定の条件でだけ問題が起きる
  - 放っておくと、あとで困る
- 低
  - 読みやすさ・好み・小さな改善

7〜10章で見つかる問題の重さ：

- 重大
  - パスワード・AWS の鍵・秘密鍵が、
    Git の履歴か tfstate に入っている
    （GitHub に送り済みなら、作り直しが要る）
  - 5432番や EC2 の入口が、外に開いている
  - ALB 以外に、全世界（`0.0.0.0/0`）の
    入口がある
  - S3 のバケットが公開になっている
- 高
  - 自分の IP・アカウント番号・RDS や
    EC2 の住所が、GitHub に送り済みの
    履歴に入っている
  - 22番（SSH）が開いている
  - コードと AWS の実際の設定がずれている
  - 秘密のファイルが Git の対象外に
    なっていない
- 中
  - 送っていないファイルに IP などが
    入っている
  - 資料の手順どおりにやると失敗する
    （コマンド・変数の名前の違い）
  - 案内したファイルが見つからない
- 低
  - EC2 の番号（`i-...`）が書いてある
  - 使い終わった `*.tfplan` が残っている
  - 出口の「全部許可」
  - 古い説明が残っている
  - 書き方（`fmt`）のずれ

10章の重さ：

- 10-1〜10-3 が3つとも欠けている
  （destroy 1回でデータが戻らない）：「高」
- 1つか2つ欠けている、10-4 が欠けている、
  柵がない：「中」

## 反対意見の決まり

- 報告に「反対意見」の章を必ず作り、
  作った側の判断に賛成できない点を
  はっきり書く。
  例：「この直し方には反対です。
  理由は〜。代わりに〜」
- 「検討の余地があるかもしれません」の
  ような、ぼかした言い方をしない。
- 反対する点がないときも、何を疑って
  調べ、なぜ反対しないのかを書く。
  「問題ありません」だけで終わらない。
- 根拠のない反対は作らない。
  「確かめた」と「推測」を分ける。

## 報告の形

そのままユーザーに見せる前提で書く。
表は使わず、見出しと箇条書きで書く。

1. 結論：判定（上の4つのどれか）と、
   理由を1〜2行
2. 点検の結果
   （サーバーと画面の成否と数字）
3. エラーを隠していないか
   （見つかった所と、調べた範囲）
4. ファイアウォールとデータベースの公開範囲
   （7章）：入口ごとに、コード／AWS の
   実際／決まりと合っているか
5. 秘密と IP（8章）：種類ごとの件数と
   場所（値は伏せ字のまま。GitHub に
   送り済みかも書く）。消さないための守り
   （10章）：10-1〜10-5 の結果
6. 指摘（重大・高・中・低の順）
   - 場所
   - どんな操作で何が起きるか
   - 直し方の案
   - 確かめた・推測
7. 資料との食い違い（6章と9章）
8. 反対意見
9. 確かめていないこと

章を絞ったとき・まだないもので行わなかった
ときは、その欄に「行っていない」と理由を
書く（欄は消さない）。

最初と最後の比較（決まり3）で違いが
あったときは、1の前に書く。

最後に「どれも直していません。
直すものを選んでください」と書く。
