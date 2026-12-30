package com.raisetimeline.follow;

import com.fasterxml.jackson.annotation.JsonProperty;

/**
 * フォローの一覧（R-709）と、ユーザー検索の結果（R-806）の1行。
 *
 * @param isMe 見ている人自身か。true の行には、フォローのボタンを出さない（R-703）
 * @param isFollowing 見ている人がこの人をフォローしているか
 */
public record FollowUserResponse(
        FollowUser user,
        @JsonProperty("isMe") boolean isMe,
        @JsonProperty("isFollowing") boolean isFollowing) {

    /**
     * 行の人。
     *
     * @param iconUrl アイコンの URL。アイコン画像の回まで、いつも null
     */
    public record FollowUser(
            long id, String handle, String displayName, String bio, String iconUrl) {}

    static FollowUserResponse from(FollowRow row, long viewerId) {
        return new FollowUserResponse(
                new FollowUser(row.id(), row.handle(), row.displayName(), row.bio(), null),
                row.id() == viewerId,
                row.followingByMe());
    }
}
