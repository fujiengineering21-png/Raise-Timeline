-- ユーザー検索のための索引を作る（docs/DB設計.md の 3.1・機能定義書 08）
-- このファイルは一度適用したら書き換えない。変えるときは V7__… を新しく足す
--
-- 検索は「ユーザーIDか表示名に、言葉がふくまれる人」（部分一致。R-802）。
-- 部分一致（LIKE '%言葉%'）は、ふつうの索引では速くならないので、pg_trgm の GIN 索引を使う（N-07）。
-- pg_trgm は、文字を3字ずつに区切った組で探す。3字より短い言葉は索引を使わずに探す（人数が少なければ十分速い）
--
-- 拡張は、データベース全体で1つ。public スキーマに入れる。
-- 結合テストは別のスキーマ（raise_timeline_test）で動くので、索引では public. を付けて名前を指す。
-- 付けないと、テストのスキーマから gin_trgm_ops が見えず、索引を作れない
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;

-- ユーザーIDの部分一致（handle LIKE）。ユーザーIDは小文字だけなので、言葉を小文字にして探す
CREATE INDEX ix_users_handle_trgm ON users USING gin (handle public.gin_trgm_ops);

-- 表示名の部分一致（display_name ILIKE）。大文字と小文字を区別しない（R-802）
CREATE INDEX ix_users_display_name_trgm ON users USING gin (display_name public.gin_trgm_ops);
