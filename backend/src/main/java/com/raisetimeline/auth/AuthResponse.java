package com.raisetimeline.auth;

import java.time.Instant;

/**
 * 登録・ログイン・出し直しの返事。画面は accessToken をメモリにだけ持ち、
 * {@code Authorization: Bearer <accessToken>} に付けて送る。
 *
 * <p>リフレッシュトークンは本文に入れない（HttpOnly の Cookie で渡す）。
 *
 * @param user ログインした人
 * @param accessToken JWT（ログインの証明書）。期限は15分
 * @param expiresAt accessToken の期限（UTC）
 */
public record AuthResponse(UserResponse user, String accessToken, Instant expiresAt) {}
