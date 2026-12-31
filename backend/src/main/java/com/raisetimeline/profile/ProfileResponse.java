package com.raisetimeline.profile;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.raisetimeline.image.ImageUrls;
import java.time.Instant;

/**
 * 画面に返すプロフィール（機能定義書 06 の R-601・07 の R-708）。
 *
 * @param isMe 自分のプロフィールか。true なら「プロフィールを編集」、false なら「フォローする」を出す
 * @param isFollowing 見ている人がこの人をフォローしているか
 */
public record ProfileResponse(
        ProfileUser user,
        @JsonProperty("isMe") boolean isMe,
        @JsonProperty("isFollowing") boolean isFollowing,
        long followingCount,
        long followerCount,
        long postCount) {

    /**
     * プロフィールの人。
     *
     * @param iconUrl アイコンの URL（署名付き）。アイコンがなければ null（画面は人型のアイコンを出す）
     * @param createdAt 登録した時刻（「2026年12月から利用」）
     */
    public record ProfileUser(
            long id,
            String handle,
            String displayName,
            String bio,
            String iconUrl,
            Instant createdAt) {}

    static ProfileResponse from(ProfileRow row, long viewerId, ImageUrls urls) {
        return new ProfileResponse(
                new ProfileUser(
                        row.id(),
                        row.handle(),
                        row.displayName(),
                        row.bio(),
                        urls.urlOf(row.iconKey()),
                        row.createdAt()),
                row.id() == viewerId,
                row.followingByMe(),
                row.followingCount(),
                row.followerCount(),
                row.postCount());
    }
}
