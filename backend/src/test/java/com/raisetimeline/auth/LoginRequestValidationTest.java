package com.raisetimeline.auth;

import static org.assertj.core.api.Assertions.assertThat;

import jakarta.validation.ConstraintViolation;
import jakarta.validation.Validation;
import jakarta.validation.ValidatorFactory;
import java.util.Set;
import java.util.stream.Collectors;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** ログインの入力チェック（機能定義書 01 の5章）。形は見ないが、制御文字は断る。 */
class LoginRequestValidationTest {

    private static Set<String> messages(LoginRequest request) {
        try (ValidatorFactory factory = Validation.buildDefaultValidatorFactory()) {
            return factory.getValidator().validate(request).stream()
                    .map(ConstraintViolation::getMessage)
                    .collect(Collectors.toSet());
        }
    }

    @Test
    @DisplayName("どちらも入っていれば、形は見ずに通す")
    void anyShapePasses() {
        assertThat(messages(new LoginRequest("not-an-email", "x"))).isEmpty();
    }

    @Test
    @DisplayName("どちらも空なら、それぞれ「入れてください」を出す")
    void emptyFails() {
        assertThat(messages(new LoginRequest(" ", "")))
                .containsExactlyInAnyOrder("メールアドレスを入れてください", "パスワードを入れてください");
    }

    @Test
    @DisplayName("M2：メールアドレスに NUL が入っていたら断る")
    void nulInEmailFails() {
        assertThat(messages(new LoginRequest("taro\u0000@example.com", "password1")))
                .containsExactly("メールアドレスに使えない文字が入っています");
    }

    @Test
    @DisplayName("メールアドレスの前後の NBSP・全角の空白も取り、小文字にそろえる（登録と同じ）")
    void emailInvisibleEdgesAreTrimmed() {
        assertThat(new LoginRequest("\u3000Taro@Example.com\u00A0", "password1").email())
                .isEqualTo("taro@example.com");
    }

    @Test
    @DisplayName("ログに出しても、メールアドレスとパスワードは伏せる")
    void toStringHidesSecrets() {
        assertThat(new LoginRequest("taro@example.com", "password1").toString())
                .doesNotContain("taro")
                .doesNotContain("password1");
    }
}
