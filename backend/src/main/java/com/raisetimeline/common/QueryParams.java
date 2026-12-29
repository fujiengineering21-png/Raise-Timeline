package com.raisetimeline.common;

import org.springframework.http.HttpStatus;
import org.springframework.security.oauth2.jwt.Jwt;

/** API の呼び出しから値を読む手助け（続きの位置・だれの操作か）。 */
public final class QueryParams {

    /** 続きの位置が正しくないときの文（02・05 の5章）。 */
    public static final String CURSOR_MESSAGE = "続きの位置が正しくありません";

    private QueryParams() {}

    /** だれの操作か。アクセストークン（JWT）の subject（ユーザーの ID）で知る。 */
    public static long userId(Jwt jwt) {
        return Long.parseLong(jwt.getSubject());
    }

    /** 続きの位置（1以上）。送られていなければ null（最初から読む）。読めなければ 400。 */
    public static Long optionalCursor(String cursor) {
        return cursor == null ? null : number(cursor, 1, CURSOR_MESSAGE);
    }

    /** 数字だけの文字を、min 以上の整数として読む。読めなければ 400。 */
    public static long number(String value, long min, String message) {
        long parsed;
        try {
            parsed = value == null ? Long.MIN_VALUE : Long.parseLong(value);
        } catch (NumberFormatException ex) {
            throw badRequest(message);
        }
        if (parsed < min) {
            throw badRequest(message);
        }
        return parsed;
    }

    private static ApiException badRequest(String message) {
        return new ApiException(HttpStatus.BAD_REQUEST, "BAD_REQUEST", message);
    }
}
