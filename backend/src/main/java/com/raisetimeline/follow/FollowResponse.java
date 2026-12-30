package com.raisetimeline.follow;

/**
 * フォローする・やめるの返事（R-704・R-705）。
 *
 * @param following 今フォロー中か
 * @param followerCount 相手のフォロワーの数（画面の数を正しく直すため）
 */
public record FollowResponse(boolean following, long followerCount) {}
