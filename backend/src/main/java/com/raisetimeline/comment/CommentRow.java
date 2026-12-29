package com.raisetimeline.comment;

import java.time.Instant;

/** データベースから読んだコメント1件と、書いた人。MyBatis が comments と users をつないで作る。 */
public record CommentRow(
        long id,
        long postId,
        long userId,
        String authorHandle,
        String authorDisplayName,
        String authorIconKey,
        String body,
        Instant createdAt) {}
