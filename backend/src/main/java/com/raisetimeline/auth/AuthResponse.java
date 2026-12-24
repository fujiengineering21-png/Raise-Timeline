package com.raisetimeline.auth;

import java.time.Instant;

/**
 * 登録とログインの返事。画面は token を {@code Authorization: Bearer <token>} に付けて送る。
 *
 * @param user ログインした人
 * @param token JWT（ログインの証明書）。期限は1時間
 * @param expiresAt token の期限（UTC）
 */
public record AuthResponse(UserResponse user, String token, Instant expiresAt) {}
