package com.raisetimeline.post;

import com.raisetimeline.auth.validation.TextRules;
import java.util.regex.Pattern;

/**
 * 投稿の本文の整え方（機能定義書 03 の5章）。画面（frontend/src/features/posts/postText.ts）と同じ順で整える。
 *
 * <ol>
 *   <li>改行を LF（\n）にそろえる（CR LF・CR → LF）
 *   <li>前後の空白と改行を取る（{@link TextRules#trimSpaces}。NBSP・全角の空白もふくむ）
 *   <li>改行が4つ以上続いたら、3つにする
 * </ol>
 */
public final class PostText {

    /** 本文の最大の字数（R-302）。 */
    public static final int MAX_LENGTH = 280;

    private static final Pattern LINE_BREAKS = Pattern.compile("\r\n?");

    private static final Pattern TOO_MANY_NEWLINES = Pattern.compile("\n{4,}");

    private PostText() {}

    public static String normalize(String body) {
        if (body == null) {
            return null;
        }
        String unified = LINE_BREAKS.matcher(body).replaceAll("\n");
        return TOO_MANY_NEWLINES.matcher(TextRules.trimSpaces(unified)).replaceAll("\n\n\n");
    }
}
