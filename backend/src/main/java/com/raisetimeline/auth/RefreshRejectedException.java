package com.raisetimeline.auth;

import com.raisetimeline.common.ApiException;
import org.springframework.http.HttpStatus;

/**
 * リフレッシュトークンが使えないとき（ない・期限切れ・止めた・盗まれた疑い）。
 * {@link AuthController} が 401 と一緒に、使えない Cookie を消す指示を返す。
 */
public class RefreshRejectedException extends ApiException {

    private static final long serialVersionUID = 1L;

    public RefreshRejectedException() {
        super(HttpStatus.UNAUTHORIZED, "REFRESH_INVALID", "ログインの期限が切れました。もう一度ログインしてください");
    }
}
