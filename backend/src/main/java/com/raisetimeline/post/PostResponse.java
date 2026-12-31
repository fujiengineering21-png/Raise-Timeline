package com.raisetimeline.post;

import com.raisetimeline.image.ImageUrls;
import java.time.Instant;

/**
 * 画面に返す投稿1件（機能定義書 02 の R-208）。
 *
 * <p>画像とアイコンの URL は、キーから計算で作る（1件ずつ S3 やデータベースに聞かない。N+1 を起こさない）。
 *
 * @param imageUrl 画像の URL（署名付き。15分で切れる）。画像がなければ null
 * @param likedByMe 自分がいいねしたか（R-401）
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
     * @param iconUrl アイコンの URL（署名付き）。アイコンがなければ null（画面は人型のアイコンを出す）。
     *     読むたびに今のアイコンを使うので、過去の投稿のアイコンも新しくなる（AC-605）
     */
    public record Author(long id, String handle, String displayName, String iconUrl) {}

    static PostResponse from(PostRow row, long viewerId, ImageUrls urls) {
        return new PostResponse(
                row.id(),
                new Author(
                        row.userId(),
                        row.authorHandle(),
                        row.authorDisplayName(),
                        urls.urlOf(row.authorIconKey())),
                row.body(),
                urls.urlOf(row.imageKey()),
                row.likeCount(),
                row.commentCount(),
                row.likedByMe(),
                row.userId() == viewerId,
                row.createdAt(),
                row.editedAt());
    }
}
