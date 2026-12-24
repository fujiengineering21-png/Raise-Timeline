package com.raisetimeline.auth;

import java.time.Instant;

/**
 * 出したリフレッシュトークン。value は Cookie にだけ入れ、返事の本文やログには出さない。
 *
 * @param value 券そのもの（32バイトの乱数を Base64URL にしたもの）
 * @param expiresAt 期限
 */
public record IssuedRefreshToken(String value, Instant expiresAt) {

    /** ログに券が出ないように、中身を隠す。 */
    @Override
    public String toString() {
        return "IssuedRefreshToken[value=***, expiresAt=" + expiresAt + "]";
    }
}
