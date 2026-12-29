package com.raisetimeline.post;

import java.time.Instant;

/**
 * データベースから読んだ投稿1件と、書いた人。MyBatis が posts と users をつないで作る。
 *
 * @param likedByMe 見ている人がいいねしたか。likes を同じ SQL で LEFT JOIN して読む（DB設計 4.3）
 * @param editedAt 編集した時刻。null なら編集していない
 */
public record PostRow(
        long id,
        long userId,
        String authorHandle,
        String authorDisplayName,
        String authorIconKey,
        String body,
        String imageKey,
        int likeCount,
        int commentCount,
        boolean likedByMe,
        Instant createdAt,
        Instant editedAt) {}
