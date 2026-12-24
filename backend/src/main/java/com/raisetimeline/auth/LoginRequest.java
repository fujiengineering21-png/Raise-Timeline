package com.raisetimeline.auth;

import com.raisetimeline.auth.validation.NoControlChars;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import java.util.Locale;

/**
 * ログインで届く中身（機能定義書 01 の R-104・5章）。どちらも必須で、形のチェックはしない。
 * ただし、データベースが受け取れない制御文字（NUL など）がメールアドレスに入っていたら断る。
 * メールアドレスは、登録のときと同じく前後の空白を取って小文字にそろえる。
 */
public record LoginRequest(
        @NotBlank(message = "メールアドレスを入れてください") @NoControlChars(message = "メールアドレスに使えない文字が入っています")
                String email,
        @NotEmpty(message = "パスワードを入れてください") String password) {

    public LoginRequest {
        email = email == null ? null : email.strip().toLowerCase(Locale.ROOT);
    }

    /** ログに出しても秘密がもれないように、パスワードとメールアドレスを伏せる。 */
    @Override
    public String toString() {
        return "LoginRequest[email=***, password=***]";
    }
}
