package com.raisetimeline.post;

import com.raisetimeline.auth.validation.CodePointLength;
import com.raisetimeline.auth.validation.HasVisibleChar;
import com.raisetimeline.auth.validation.NoControlChars;
import jakarta.validation.constraints.NotEmpty;

/**
 * 投稿と編集で届く中身（機能定義書 03 の R-302・5章）。
 *
 * <p>作るときに本文を整え（{@link PostText#normalize}）、チェックは整えたあとの値に対して行う。
 * 空・長すぎる・見えない文字だけは、どれも同じ「本文は1〜280字で入力してください」にする（6章）。
 *
 * <p>画像は、画像の回で {@code imageKey} を足す（今の JSON の形のまま広げられる）。
 */
public record PostRequest(
        @NotEmpty(message = PostRequest.LENGTH_MESSAGE)
                @CodePointLength(
                        min = 1,
                        max = PostText.MAX_LENGTH,
                        message = PostRequest.LENGTH_MESSAGE)
                @NoControlChars(allowLineBreaks = true, message = "本文に使えない文字が入っています")
                @HasVisibleChar(message = PostRequest.LENGTH_MESSAGE)
                String body) {

    static final String LENGTH_MESSAGE = "本文は1〜280字で入力してください";

    public PostRequest {
        body = PostText.normalize(body);
    }
}
