package com.raisetimeline.common;

import java.util.Map;

/**
 * エラーの中身。
 *
 * @param code プログラムで見分けるための記号（例：EMAIL_TAKEN）
 * @param message 画面に出してよい日本語の文（SQL やプログラムの内部情報は入れない）
 * @param fields 項目ごとの理由（項目名 → 日本語の文）。画面が入力欄の下に赤字で出す。ないときは空
 */
public record ApiError(String code, String message, Map<String, String> fields) {

    public ApiError {
        fields = fields == null ? Map.of() : Map.copyOf(fields);
    }

    public static ApiError of(String code, String message) {
        return new ApiError(code, message, Map.of());
    }
}
