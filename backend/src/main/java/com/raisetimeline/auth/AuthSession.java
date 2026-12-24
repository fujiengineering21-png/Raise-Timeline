package com.raisetimeline.auth;

/**
 * ログインできたときに作るもの一式。本文に入れる分と、Cookie に入れる分を分けて持つ。
 *
 * @param response 返事の本文（だれか・アクセストークン・その期限）
 * @param refreshToken Cookie に入れるリフレッシュトークン
 */
public record AuthSession(AuthResponse response, IssuedRefreshToken refreshToken) {}
