package com.raisetimeline.follow;

/**
 * フォローの一覧の1行。相手の人と「見ている人がフォローしているか」を、同じ SQL で読む（DB設計 4.7）。
 *
 * @param followId follows の行の ID。一覧の続きを読む位置に使う
 * @param followingByMe 見ている人が、この人をフォローしているか
 */
public record FollowRow(
        long followId,
        long id,
        String handle,
        String displayName,
        String bio,
        String iconKey,
        boolean followingByMe) {}
