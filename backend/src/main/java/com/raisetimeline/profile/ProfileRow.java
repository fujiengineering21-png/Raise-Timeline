package com.raisetimeline.profile;

import java.time.Instant;

/**
 * データベースから読んだプロフィール1人分。数と「フォローしているか」も、同じ SQL で読む（DB設計 4.8）。
 *
 * @param followingByMe 見ている人が、この人をフォローしているか
 */
public record ProfileRow(
        long id,
        String handle,
        String displayName,
        String bio,
        String iconKey,
        Instant createdAt,
        long followingCount,
        long followerCount,
        long postCount,
        boolean followingByMe) {}
