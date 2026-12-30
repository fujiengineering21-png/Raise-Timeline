package com.raisetimeline.search;

import com.raisetimeline.auth.validation.TextRules;
import com.raisetimeline.common.ApiException;
import java.util.Locale;
import java.util.Optional;
import org.springframework.http.HttpStatus;

/** 検索の言葉の整え方と確かめ方（機能定義書 08 の5章）。画面の features/search/searchWord.ts と同じ決まり。 */
final class SearchWord {

    /** 言葉の長さの上限（文字の数で数える。R-303 と同じ）。 */
    static final int MAX_LENGTH = 50;

    static final String TOO_LONG = "50字以内で入力してください";

    private SearchWord() {}

    /**
     * 前後の空白を取り、先頭の @ を1つ取る（R-804）。
     *
     * @param raw 届いた言葉（null は空と同じ）
     */
    static String normalize(String raw) {
        String trimmed = TextRules.trimSpaces(raw == null ? "" : raw);
        return trimmed.startsWith("@") ? trimmed.substring(1) : trimmed;
    }

    /**
     * 探せる言葉にする。長すぎれば 400。だれにも合わないと分かっているときは空。
     *
     * <p>空の言葉は探さない（08 の5章）。制御文字の入った言葉も探さない。
     * ユーザーIDと表示名には制御文字を入れられないので合う人はいない。PostgreSQL は NUL の文字を受け取れないため、
     * データベースへ送る前に止める（送ると 500 になる）。
     */
    static Optional<String> searchable(String raw) {
        String word = normalize(raw);
        if (word.codePointCount(0, word.length()) > MAX_LENGTH) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "BAD_REQUEST", TOO_LONG);
        }
        if (word.isEmpty() || word.codePoints().anyMatch(Character::isISOControl)) {
            return Optional.empty();
        }
        // ユーザーIDは小文字だけ（01 の5章）。表示名は ILIKE で比べるので、小文字にしても合う
        return Optional.of(word.toLowerCase(Locale.ROOT));
    }

    /** LIKE の特別な記号（% と _ と、逃がすための \）を、ふつうの文字として探せるようにする（AC-806）。 */
    static String escapeLike(String word) {
        return word.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }
}
