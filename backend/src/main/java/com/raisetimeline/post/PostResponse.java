package com.raisetimeline.post;

import java.time.Instant;

/**
 * 画面に返す投稿1件（機能定義書 02 の R-208）。
 *
 * <p>画像・アイコン・いいねは、それぞれの回で中身を入れる。今は形だけをそろえておく。
 *
 * @param imageUrl 画像の URL。画像の回まで null
 * @param likedByMe 自分がいいねしたか。いいねの回まで false
 * @param mine 自分の投稿か。true のときだけ「…」メニュー（編集・削除）を出す（R-312）
 * @param editedAt 編集した時刻。null でなければ「編集済み」（R-308）
 */
public record PostResponse(
        long id,
        Author author,
        String body,
        String imageUrl,
        int likeCount,
        int commentCount,
        boolean likedByMe,
        boolean mine,
        Instant createdAt,
        Instant editedAt) {

    /**
     * 書いた人。
     *
     * @param iconUrl アイコンの URL。プロフィールの回まで null（画面は人型のアイコンを出す）
     */
    public record Author(long id, String handle, String displayName, String iconUrl) {}

    static PostResponse from(PostRow row, long viewerId) {
        return new PostResponse(
                row.id(),
                new Author(row.userId(), row.authorHandle(), row.authorDisplayName(), null),
                row.body(),
                null,
                row.likeCount(),
                row.commentCount(),
                false,
                row.userId() == viewerId,
                row.createdAt(),
                row.editedAt());
    }
}
