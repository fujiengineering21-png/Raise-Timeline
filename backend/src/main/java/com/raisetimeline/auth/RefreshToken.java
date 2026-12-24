package com.raisetimeline.auth;

import java.time.Instant;
import java.util.UUID;

/**
 * refresh_tokens の1行。券そのものは持たず、SHA-256 の値だけを持つ。
 *
 * @param id 行の番号
 * @param userId だれの券か
 * @param familyId 同じログインから続く券の家族
 * @param expiresAt 期限
 * @param usedAt 出し直しに使った時刻（null＝まだ使っていない）
 * @param revokedAt 止めた時刻（null＝止めていない）
 */
public record RefreshToken(
        long id,
        long userId,
        UUID familyId,
        Instant expiresAt,
        Instant usedAt,
        Instant revokedAt) {}
