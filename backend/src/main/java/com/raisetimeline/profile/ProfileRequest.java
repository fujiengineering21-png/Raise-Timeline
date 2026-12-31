package com.raisetimeline.profile;

import com.raisetimeline.auth.validation.CodePointLength;
import com.raisetimeline.auth.validation.HasVisibleChar;
import com.raisetimeline.auth.validation.NoControlChars;
import com.raisetimeline.auth.validation.TextRules;
import com.raisetimeline.post.PostText;
import jakarta.validation.constraints.NotEmpty;

/**
 * プロフィールの編集で届く中身（機能定義書 06 の R-604・5章）。
 * JSON でも、画像を送る形（multipart/form-data の文字の項目）でも、同じ形で受け取る。
 * アイコン画像は、この中身とは別の項目（icon・removeIcon）で受け取る（ProfileController）。
 *
 * <p>作るときに整え、チェックは整えたあとの値に対して行う。
 *
 * <ul>
 *   <li>表示名：前後の空白を取る。空・空白だけ・51字以上は、どれも同じ文にする
 *   <li>自己紹介：投稿の本文と同じに整える（{@link PostText#normalize}）。送られなければ空
 * </ul>
 *
 * <p>ユーザーIDは受け取らない（R-605）。送られても使わない。
 */
public record ProfileRequest(
        @NotEmpty(message = ProfileRequest.NAME_MESSAGE)
                @CodePointLength(min = 1, max = 50, message = ProfileRequest.NAME_MESSAGE)
                @NoControlChars(message = "表示名に使えない文字が入っています")
                @HasVisibleChar(message = ProfileRequest.NAME_MESSAGE)
                String displayName,
        @CodePointLength(max = ProfileRequest.BIO_MAX, message = "自己紹介は160字以内で入力してください")
                @NoControlChars(allowLineBreaks = true, message = "自己紹介に使えない文字が入っています")
                String bio) {

    static final String NAME_MESSAGE = "表示名は1〜50字で入力してください";

    static final int BIO_MAX = 160;

    public ProfileRequest {
        displayName = TextRules.trimSpaces(displayName);
        bio = bio == null ? "" : PostText.normalize(bio);
    }
}
