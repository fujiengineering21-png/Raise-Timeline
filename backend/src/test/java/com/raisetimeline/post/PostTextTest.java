package com.raisetimeline.post;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/**
 * 本文の整え方（機能定義書 03 の5章）。画面の postText.test.ts と同じ例を使う。
 * 例を変えるときは、両方を同じに直す。
 */
class PostTextTest {

    @ParameterizedTest(name = "[{index}] {2}")
    @CsvSource(
            delimiter = '|',
            value = {
                "'  こんにちは  '|'こんにちは'|前後の空白を取る",
                "'\\n\\nこんにちは\\n\\n'|'こんにちは'|前後の改行を取る",
                "'\\u00A0\\u3000こんにちは\\uFEFF'|'こんにちは'|NBSP・全角の空白・BOM も取る",
                "'a\\r\\nb\\rc'|'a\\nb\\nc'|CR LF と CR を LF にそろえる",
                "'a\\n\\n\\n\\n\\nb'|'a\\n\\n\\nb'|改行は続けて3つまで",
                "'a\\n\\n\\nb'|'a\\n\\n\\nb'|改行3つはそのまま",
                "'a \\n b'|'a \\n b'|途中の空白はそのまま",
                "'\\u200Bこんにちは'|'\\u200Bこんにちは'|ゼロ幅の空白は取らない（あとのチェックで見る）"
            })
    void normalizes(String raw, String expected, String reason) {
        assertThat(PostText.normalize(unescape(raw))).isEqualTo(unescape(expected));
    }

    @Test
    @DisplayName("null はそのまま、空白と改行だけなら空になる")
    void nullAndBlank() {
        assertThat(PostText.normalize(null)).isNull();
        assertThat(PostText.normalize(" \n\u3000\r\n ")).isEmpty();
    }

    /** CSV の中の \n・\r・\\uXXXX を、本当の文字に戻す。 */
    private static String unescape(String value) {
        StringBuilder out = new StringBuilder();
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            if (c != '\\' || i + 1 >= value.length()) {
                out.append(c);
                continue;
            }
            char next = value.charAt(++i);
            switch (next) {
                case 'n' -> out.append('\n');
                case 'r' -> out.append('\r');
                case 'u' -> {
                    out.append((char) Integer.parseInt(value.substring(i + 1, i + 5), 16));
                    i += 4;
                }
                default -> out.append('\\').append(next);
            }
        }
        return out.toString();
    }
}
