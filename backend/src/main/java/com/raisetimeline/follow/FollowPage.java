package com.raisetimeline.follow;

import java.util.List;

/**
 * フォローの一覧の20人ぶん（R-709）。
 *
 * @param nextCursor 続きを読むときに送る値（最後の行の follows の ID）。もう続きがなければ null
 */
public record FollowPage(List<FollowUserResponse> items, Long nextCursor) {

    public FollowPage {
        items = List.copyOf(items);
    }
}
