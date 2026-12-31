package com.raisetimeline.comment;

import com.raisetimeline.image.ImageUrls;
import com.raisetimeline.post.PostResponse;
import java.time.Instant;

/**
 * 画面に返すコメント1件（機能定義書 05 の R-505）。
 *
 * @param mine 自分のコメントか。true のときだけ「…」メニュー（削除）を出す（R-507・AC-506）
 */
public record CommentResponse(
        long id, PostResponse.Author author, String body, Instant createdAt, boolean mine) {

    /** 書いた人のアイコンは、読むたびに users を JOIN したキーから作る（変えたら過去の分も新しくなる。AC-605）。 */
    static CommentResponse from(CommentRow row, long viewerId, ImageUrls urls) {
        return new CommentResponse(
                row.id(),
                new PostResponse.Author(
                        row.userId(),
                        row.authorHandle(),
                        row.authorDisplayName(),
                        urls.urlOf(row.authorIconKey())),
                row.body(),
                row.createdAt(),
                row.userId() == viewerId);
    }
}
