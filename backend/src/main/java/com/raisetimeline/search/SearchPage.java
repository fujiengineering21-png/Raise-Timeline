package com.raisetimeline.search;

import com.raisetimeline.follow.FollowUserResponse;
import java.util.List;

/**
 * 検索の結果の20人ぶん（R-806・R-807）。行の形は、フォローの一覧と同じ。
 *
 * @param nextOffset 続きを読むときに送る値（何件目から）。もう続きがなければ null
 */
public record SearchPage(List<FollowUserResponse> items, Integer nextOffset) {

    public SearchPage {
        items = List.copyOf(items);
    }

    static SearchPage empty() {
        return new SearchPage(List.of(), null);
    }
}
