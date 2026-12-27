package com.raisetimeline.post;

import java.util.List;

/**
 * タイムラインの20件ぶん（機能定義書 02 の R-204・R-205）。
 *
 * @param nextCursor 続きを読むときに送る値（最後の投稿の ID）。もう続きがなければ null
 */
public record TimelinePage(List<PostResponse> items, Long nextCursor) {

    public TimelinePage {
        items = List.copyOf(items);
    }
}
