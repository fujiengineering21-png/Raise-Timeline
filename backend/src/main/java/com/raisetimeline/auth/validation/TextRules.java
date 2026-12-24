package com.raisetimeline.auth.validation;

/**
 * 画面とサーバーでそろえる、文字の決まり（機能定義書 01 の5章）。
 *
 * <p>前後から取る「空白」は、画面（{@code frontend/src/lib/text.ts} の {@code SPACE_CHARS}）と
 * 同じ並びにする。Java の {@code strip()} は NBSP（U+00A0）を取らず、JavaScript の {@code trim()} は
 * NEL（U+0085）を取らない。どちらか片方に合わせると、画面は「正しい」と言うのに、サーバーは別の値で
 * 保存してしまう（見た目が同じアドレスで、2つ目のアカウントが作れる）。だから、両方の和を自分で決める。
 */
public final class TextRules {

    /**
     * 前後から取る空白（正規表現の文字クラスの中身）。
     *
     * <p>タブ・改行・VT・FF・CR・空白・NEL・NBSP・オガム文字の空白・U+2000〜U+200A の空白・
     * 行と段落の区切り・狭い NBSP・数学用の空白・全角空白（U+3000）・BOM（U+FEFF）。
     */
    public static final String SPACE_CHARS =
            "\\t\\n\\x0B\\f\\r \\x85\\xA0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000\\uFEFF";

    /**
     * メールアドレスの形。途中の空白（{@link #SPACE_CHARS}）と、ゼロ幅の空白などの「書式の文字」（\p{Cf}）は
     * 使えない。見えない字が入ると、見た目が同じ別のアドレスになるため。
     *
     * <p>{@code ++} は「一度取ったら戻らない」書き方。長い入力でも、かかる時間が字数に比例するだけで済む。
     */
    public static final String EMAIL_PATTERN =
            "^$|^[^@"
                    + SPACE_CHARS
                    + "\\p{Cf}]++@[^@."
                    + SPACE_CHARS
                    + "\\p{Cf}]++(?:\\.[^@."
                    + SPACE_CHARS
                    + "\\p{Cf}]++)++$";

    private TextRules() {}

    /**
     * 前後の空白（{@link #SPACE_CHARS}）を取り除く。途中の空白はそのまま残す。
     *
     * <p>正規表現を使わずに1字ずつ見るので、空白がどれだけ長く続いても、時間は字数に比例するだけで済む。
     *
     * @param value 届いた値（null は null のまま）
     * @return 前後の空白を取った値
     */
    public static String trimSpaces(String value) {
        if (value == null) {
            return null;
        }
        int start = 0;
        int end = value.length();
        while (start < end && isSpace(value.charAt(start))) {
            start++;
        }
        while (end > start && isSpace(value.charAt(end - 1))) {
            end--;
        }
        return value.substring(start, end);
    }

    /** {@link #SPACE_CHARS} の1字か。どれも BMP の文字なので、char で比べられる。 */
    static boolean isSpace(char c) {
        return (c >= '\t' && c <= '\r')
                || c == ' '
                || c == '\u0085'
                || c == '\u00A0'
                || c == '\u1680'
                || (c >= '\u2000' && c <= '\u200A')
                || c == '\u2028'
                || c == '\u2029'
                || c == '\u202F'
                || c == '\u205F'
                || c == '\u3000'
                || c == '\uFEFF';
    }
}
