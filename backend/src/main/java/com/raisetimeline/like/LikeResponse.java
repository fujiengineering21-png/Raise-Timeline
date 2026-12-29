package com.raisetimeline.like;

/**
 * いいね・取り消しの返事（機能定義書 04）。画面は、この値でハートと数を確定する（R-405）。
 *
 * @param liked 今、自分がいいねしているか
 * @param likeCount 今の、いいねの数
 */
public record LikeResponse(boolean liked, int likeCount) {}
