package com.raisetimeline.user;

import java.time.Instant;

/**
 * users の表の1行（DB設計 3.1）。パスワードは BCrypt で変えたものだけを持つ。
 *
 * <p>passwordHash と email を持つので、このまま画面へ返さない。返すときは UserResponse に移す。
 */
public record User(
        long id,
        String handle,
        String displayName,
        String email,
        String passwordHash,
        String bio,
        String iconKey,
        int failedLoginCount,
        Instant lockedUntil,
        Instant createdAt) {}
