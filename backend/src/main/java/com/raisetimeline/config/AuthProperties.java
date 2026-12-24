package com.raisetimeline.config;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * ログインの券の設定（application.properties の raise.auth.*）。書かなければ、下の初めの値になる。
 *
 * @param accessTokenTtl アクセストークン（JWT）の期限。初めは15分（要件定義書 Q5）
 * @param refreshTokenTtl リフレッシュトークンの期限。最後に使ってから数える。初めは7日
 * @param cookieSecure リフレッシュの Cookie に Secure（https だけで送る）を付けるか。初めは付ける。
 *     Chrome と curl は http://localhost を安全な場所とみなすので、手元でも付けたまま動く
 */
@ConfigurationProperties("raise.auth")
public record AuthProperties(
        @DefaultValue("15m") Duration accessTokenTtl,
        @DefaultValue("7d") Duration refreshTokenTtl,
        @DefaultValue("true") boolean cookieSecure) {}
