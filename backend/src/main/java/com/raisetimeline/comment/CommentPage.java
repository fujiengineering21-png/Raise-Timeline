package com.raisetimeline.comment;

import java.util.List;

/**
 * コメントの20件ぶん（機能定義書 05 の R-504）。古い順。
 *
 * @param nextCursor 続きを読むときに送る値（最後のコメントの ID）。もう続きがなければ null
 */
public record CommentPage(List<CommentResponse> items, Long nextCursor) {

    public CommentPage {
        items = List.copyOf(items);
    }
}
