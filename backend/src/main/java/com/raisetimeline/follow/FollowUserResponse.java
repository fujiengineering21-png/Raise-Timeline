package com.raisetimeline.follow;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.raisetimeline.image.ImageUrls;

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
     * @param iconUrl アイコンの URL（署名付き）。アイコンがなければ null（画面は人型のアイコンを出す）
     */
    public record FollowUser(
            long id, String handle, String displayName, String bio, String iconUrl) {}

    static FollowUserResponse from(FollowRow row, long viewerId, ImageUrls urls) {
        return new FollowUserResponse(
                new FollowUser(
                        row.id(),
                        row.handle(),
                        row.displayName(),
                        row.bio(),
                        urls.urlOf(row.iconKey())),
                row.id() == viewerId,
                row.followingByMe());
    }
}
