package com.raisetimeline.post;

import static org.assertj.core.api.Assertions.assertThat;

import jakarta.validation.ConstraintViolation;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import jakarta.validation.ValidatorFactory;
import java.util.Set;
import java.util.stream.Collectors;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/** 投稿の本文の入力チェック（機能定義書 03 の5章）を、境界の値で確かめる。 */
class PostRequestValidationTest {

    private static final String LENGTH = "本文は1〜280字で入力してください";

    private static ValidatorFactory factory;

    private static Validator validator;

    @BeforeAll
    static void setUp() {
        factory = Validation.buildDefaultValidatorFactory();
        validator = factory.getValidator();
    }

    @AfterAll
    static void tearDown() {
        factory.close();
    }

    private static Set<String> messages(String body) {
        return validator.validate(new PostRequest(body)).stream()
                .map(ConstraintViolation::getMessage)
                .collect(Collectors.toSet());
    }

    @Test
    @DisplayName("届いた本文は、整えてから持つ")
    void bodyIsNormalized() {
        assertThat(new PostRequest("  a\r\n\n\n\n\nb  ").body()).isEqualTo("a\n\n\nb");
    }

    @Test
    @DisplayName("AC-303：280字は通り、281字は断る（整えたあとで数える）")
    void lengthBoundaries() {
        assertThat(messages("あ".repeat(280))).isEmpty();
        assertThat(messages("あ".repeat(281))).containsExactly(LENGTH);
        assertThat(messages("  " + "あ".repeat(280) + "\n\n")).isEmpty();
    }

    @Test
    @DisplayName("R-303：絵文字は1字、改行も1字と数える")
    void countsCodePoints() {
        assertThat(messages("😀".repeat(280))).isEmpty();
        assertThat(messages("😀".repeat(281))).containsExactly(LENGTH);
        assertThat(messages("あ\n".repeat(140).strip())).isEmpty();
    }

    @ParameterizedTest
    @ValueSource(strings = {"", " ", "\n\n", "　\u00A0\n"})
    @DisplayName("AC-304：空・空白と改行だけは断る")
    void blankFails(String body) {
        assertThat(messages(body)).containsExactly(LENGTH);
    }

    @Test
    @DisplayName("本文がない（null）ときも断る")
    void nullFails() {
        assertThat(messages(null)).containsExactly(LENGTH);
    }

    @ParameterizedTest
    @ValueSource(strings = {"\u200B", "\u200B\u200D", "\u3164", "\u2800\n\u200B"})
    @DisplayName("見えない文字だけは、字数の文で断る")
    void invisibleOnlyFails(String body) {
        assertThat(messages(body)).containsExactly(LENGTH);
    }

    @ParameterizedTest
    @ValueSource(strings = {"こん\u0000にちは", "こん\u0007にちは", "こん\u001Bにちは", "こん\u0085にちは"})
    @DisplayName("制御文字（改行とタブ以外）は断る")
    void controlCharactersFail(String body) {
        assertThat(messages(body)).containsExactly("本文に使えない文字が入っています");
    }

    @Test
    @DisplayName("途中の改行とタブは使える")
    void lineBreaksAndTabsPass() {
        assertThat(messages("1行目\n2行目\tタブ")).isEmpty();
    }

    @Test
    @DisplayName("AC-312：<script> は、ふつうの文字として通す（出すときに HTML にしない）")
    void scriptTagIsJustText() {
        assertThat(messages("<script>alert(1)</script>")).isEmpty();
    }
}
