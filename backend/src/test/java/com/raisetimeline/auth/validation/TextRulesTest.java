package com.raisetimeline.auth.validation;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/** 空白の取り方とメールアドレスの形（画面の lib/text.ts と同じ決まり）を確かめる。 */
class TextRulesTest {

    private static final Pattern SPACE_CLASS = Pattern.compile("[" + TextRules.SPACE_CHARS + "]");

    private static final Pattern EMAIL = Pattern.compile(TextRules.EMAIL_PATTERN);

    @Test
    @DisplayName("正規表現の文字の集まりと isSpace は、BMP のすべての文字で答えが同じ")
    void classAndLoopAgree() {
        for (char c = 0; c < Character.MAX_VALUE; c++) {
            assertThat(TextRules.isSpace(c))
                    .as("U+%04X", (int) c)
                    .isEqualTo(SPACE_CLASS.matcher(String.valueOf(c)).matches());
        }
    }

    @Test
    @DisplayName("画面（frontend/src/lib/text.ts）の SPACE_CHARS と、一字も違わない")
    void sameAsFrontend() throws Exception {
        String source = Files.readString(Path.of("../frontend/src/lib/text.ts"));
        Matcher matcher = Pattern.compile("SPACE_CHARS =\\s*'([^']+)'").matcher(source);
        assertThat(matcher.find()).as("text.ts に SPACE_CHARS が見つからない").isTrue();
        // TypeScript の文字の中では \\ が \ 1字なので、戻してから比べる
        assertThat(matcher.group(1).replace("\\\\", "\\")).isEqualTo(TextRules.SPACE_CHARS);
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                " ", "\t", "\n", "\u000B", "\f", "\r", "\u0085", "\u00A0", "\u1680", "\u2000",
                "\u2005", "\u200A", "\u2028", "\u2029", "\u202F", "\u205F", "\u3000", "\uFEFF"
            })
    @DisplayName("決めた空白は、前後から取り除く")
    void trimsEachSpace(String space) {
        assertThat(TextRules.trimSpaces(space + "太郎" + space)).isEqualTo("太郎");
    }

    @Test
    @DisplayName("途中の空白は残す")
    void keepsInnerSpaces() {
        assertThat(TextRules.trimSpaces("\u00A0太\u00A0郎\u3000")).isEqualTo("太\u00A0郎");
    }

    @Test
    @DisplayName("ゼロ幅の空白と制御文字は取らない（あとの入力チェックで断る）")
    void doesNotTrimInvisibleOrControl() {
        assertThat(TextRules.trimSpaces("\u200B太郎")).isEqualTo("\u200B太郎");
        assertThat(TextRules.trimSpaces("太郎\u001C")).isEqualTo("太郎\u001C");
        assertThat(TextRules.trimSpaces("太郎\u0000")).isEqualTo("太郎\u0000");
    }

    @Test
    @DisplayName("null はそのまま、空白だけなら空の文字になる")
    void nullAndBlank() {
        assertThat(TextRules.trimSpaces(null)).isNull();
        assertThat(TextRules.trimSpaces("\u00A0\u3000 ")).isEmpty();
    }

    @Test
    @DisplayName("メールアドレスの途中に、空白や見えない文字があれば形が正しくない")
    void emailRejectsInnerInvisibleChars() {
        assertThat(EMAIL.matcher("taro@example.com").matches()).isTrue();
        assertThat(EMAIL.matcher("").matches()).isTrue();
        assertThat(EMAIL.matcher("taro\u00A0@example.com").matches()).isFalse();
        assertThat(EMAIL.matcher("ta\u200Bro@example.com").matches()).isFalse();
        assertThat(EMAIL.matcher("taro@exa\u200Dmple.com").matches()).isFalse();
        assertThat(EMAIL.matcher("taro@example.com\u3000x").matches()).isFalse();
        assertThat(EMAIL.matcher("taro@example.\uFEFFcom").matches()).isFalse();
    }
}
