package com.raisetimeline.comment;

import com.raisetimeline.auth.validation.CodePointLength;
import com.raisetimeline.auth.validation.HasVisibleChar;
import com.raisetimeline.auth.validation.NoControlChars;
import com.raisetimeline.post.PostText;
import jakarta.validation.constraints.NotEmpty;

/**
 * コメントで届く中身（機能定義書 05 の5章）。整え方とチェックは、投稿と同じ（{@code PostRequest}）。
 *
 * <p>空・長すぎる・見えない文字だけは、どれも同じ「コメントは1〜280字で入力してください」にする（6章）。
 */
public record CommentRequest(
        @NotEmpty(message = CommentRequest.LENGTH_MESSAGE)
                @CodePointLength(
                        min = 1,
                        max = PostText.MAX_LENGTH,
                        message = CommentRequest.LENGTH_MESSAGE)
                @NoControlChars(allowLineBreaks = true, message = "本文に使えない文字が入っています")
                @HasVisibleChar(message = CommentRequest.LENGTH_MESSAGE)
                String body) {

    static final String LENGTH_MESSAGE = "コメントは1〜280字で入力してください";

    public CommentRequest {
        body = PostText.normalize(body);
    }
}
