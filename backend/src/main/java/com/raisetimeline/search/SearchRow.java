package com.raisetimeline.search;

/**
 * 検索の結果の1行。相手の人と「見ている人がフォローしているか」を、同じ SQL で読む（DB設計 4.9）。
 *
 * @param iconKey S3 の中のアイコンの名前。画像の回まで使わない
 * @param followingByMe 見ている人が、この人をフォローしているか
 */
public record SearchRow(
        long id,
        String handle,
        String displayName,
        String bio,
        String iconKey,
        boolean followingByMe) {}
