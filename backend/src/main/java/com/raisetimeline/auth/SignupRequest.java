package com.raisetimeline.auth;

import com.raisetimeline.auth.validation.CodePointLength;
import com.raisetimeline.auth.validation.HasVisibleChar;
import com.raisetimeline.auth.validation.MaxUtf8Bytes;
import com.raisetimeline.auth.validation.NoControlChars;
import com.raisetimeline.auth.validation.NotReservedHandle;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Pattern;
import java.util.Locale;

/**
 * 新規登録で届く中身（機能定義書 01 の R-102・5章）。
 *
 * <p>作るときに、メールアドレスは前後の空白を取って小文字に、表示名は前後の空白を取る。
 * チェックは、そろえたあとの値に対して行う。パスワードとユーザーIDは、届いたまま扱う。
 *
 * <p>空のときは「入れてください」だけが出るように、形と字数のチェックは空を通す。
 */
public record SignupRequest(
        @NotBlank(message = "メールアドレスを入れてください")
                @CodePointLength(max = 254, message = "メールアドレスは254文字以内にしてください")
                @Pattern(
                        // ++ は「一度取ったら戻らない」書き方。長い入力でも、かかる時間が字数に比例するだけで済む
                        regexp = "^$|^[^@\\s]++@[^@\\s.]++(?:\\.[^@\\s.]++)++$",
                        message = "メールアドレスの形が正しくありません")
                @NoControlChars(message = "メールアドレスに使えない文字が入っています")
                String email,
        @NotEmpty(message = "パスワードを入れてください")
                @CodePointLength(min = 8, max = 64, message = "パスワードは8〜64文字にしてください")
                @Pattern(
                        regexp = "(?s)^$|^(?=.*[A-Za-z])(?=.*[0-9]).*$",
                        message = "パスワードには英字と数字を両方入れてください")
                @MaxUtf8Bytes(value = 72, message = "パスワードが長すぎます。日本語などの文字を減らしてください")
                String password,
        @NotBlank(message = "ユーザーIDを入れてください")
                @Pattern(
                        regexp = "^$|^[a-z0-9_]{3,15}$",
                        message = "ユーザーIDは小文字の英字・数字・_ で3〜15文字にしてください")
                @NotReservedHandle
                String handle,
        @NotBlank(message = "表示名を入れてください")
                @CodePointLength(max = 50, message = "表示名は50文字以内にしてください")
                @NoControlChars(message = "表示名に使えない文字が入っています")
                @HasVisibleChar(message = "表示名を入れてください")
                String displayName) {

    public SignupRequest {
        email = email == null ? null : email.strip().toLowerCase(Locale.ROOT);
        displayName = displayName == null ? null : displayName.strip();
    }

    /** ログに出しても秘密がもれないように、パスワードとメールアドレスを伏せる。 */
    @Override
    public String toString() {
        return "SignupRequest[email=***, password=***, handle=" + handle + "]";
    }
}
