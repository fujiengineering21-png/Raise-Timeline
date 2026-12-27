package com.raisetimeline.post;

import com.raisetimeline.common.ApiException;
import org.springframework.http.HttpStatus;

/** タイムラインのタブ（機能定義書 02 の5章）。all と following だけを受け付ける。 */
public enum TimelineTab {
    /** すべて：全員の投稿（R-201）。 */
    ALL,
    /** フォロー中：フォローしている人の投稿と、自分の投稿（R-202）。フォローの回までは、自分の投稿だけ。 */
    FOLLOWING;

    static TimelineTab parse(String value) {
        if ("all".equals(value)) {
            return ALL;
        }
        if ("following".equals(value)) {
            return FOLLOWING;
        }
        throw new ApiException(HttpStatus.BAD_REQUEST, "BAD_REQUEST", "タブの種類が正しくありません");
    }
}
