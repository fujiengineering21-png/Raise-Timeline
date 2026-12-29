package com.raisetimeline.comment;

import com.raisetimeline.post.PostResponse;
import java.time.Instant;

/**
 * 画面に返すコメント1件（機能定義書 05 の R-505）。
 *
 * @param mine 自分のコメントか。true のときだけ「…」メニュー（削除）を出す（R-507・AC-506）
 */
public record CommentResponse(
        long id, PostResponse.Author author, String body, Instant createdAt, boolean mine) {

    static CommentResponse from(CommentRow row, long viewerId) {
        return new CommentResponse(
                row.id(),
                // アイコンはプロフィールの回まで null（画面は人型のアイコンを出す）
                new PostResponse.Author(
                        row.userId(), row.authorHandle(), row.authorDisplayName(), null),
                row.body(),
                row.createdAt(),
                row.userId() == viewerId);
    }
}
