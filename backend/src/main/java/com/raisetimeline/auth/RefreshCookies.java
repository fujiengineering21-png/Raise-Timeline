package com.raisetimeline.auth;

import com.raisetimeline.config.AuthProperties;
import java.time.Duration;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Component;

/**
 * リフレッシュトークンを入れる Cookie を作る（非機能要件 N-13・N-14）。
 *
 * <ul>
 *   <li>HttpOnly：画面の JavaScript から読めない。XSS で盗まれにくくする
 *   <li>SameSite=Strict：ほかのサイトからの依頼には付かない。CSRF を防ぐ
 *   <li>Path=/api/auth：出し直しとログアウトの API にだけ送られる
 *   <li>Secure：https だけで送る（設定 raise.auth.cookie-secure）
 * </ul>
 */
@Component
public class RefreshCookies {

    /** Cookie の名前。 */
    public static final String NAME = "rt_refresh";

    static final String PATH = "/api/auth";

    private final Duration maxAge;

    private final boolean secure;

    public RefreshCookies(AuthProperties properties) {
        this.maxAge = properties.refreshTokenTtl();
        this.secure = properties.cookieSecure();
    }

    /** 新しい券を入れる Cookie。 */
    public ResponseCookie issue(IssuedRefreshToken token) {
        return base(token.value()).maxAge(maxAge).build();
    }

    /** ブラウザに Cookie を消させる（中身を空にして、期限を0にする）。 */
    public ResponseCookie clear() {
        return base("").maxAge(Duration.ZERO).build();
    }

    private ResponseCookie.ResponseCookieBuilder base(String value) {
        return ResponseCookie.from(NAME, value)
                .httpOnly(true)
                .secure(secure)
                .sameSite("Strict")
                .path(PATH);
    }
}
