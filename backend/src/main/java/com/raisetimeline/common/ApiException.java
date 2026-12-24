package com.raisetimeline.common;

import java.util.Map;
import org.springframework.http.HttpStatus;

/**
 * 画面に理由を伝えたい、予想していた失敗（重複・ログインの失敗など）。
 * {@link ApiExceptionHandler} が、この番号と中身のまま返す。
 */
public class ApiException extends RuntimeException {

    private static final long serialVersionUID = 1L;

    private final HttpStatus status;

    private final transient ApiError error;

    public ApiException(HttpStatus status, String code, String message) {
        this(status, new ApiError(code, message, Map.of()));
    }

    public ApiException(HttpStatus status, ApiError error) {
        super(error.code());
        this.status = status;
        this.error = error;
    }

    public HttpStatus status() {
        return status;
    }

    public ApiError error() {
        return error;
    }
}
