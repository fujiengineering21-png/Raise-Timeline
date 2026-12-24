package com.raisetimeline.auth;

import com.raisetimeline.user.User;
import java.time.Instant;

/** 画面へ返すユーザーの情報。パスワードの変換結果とメールアドレスは入れない。 */
public record UserResponse(
        long id, String handle, String displayName, String bio, Instant createdAt) {

    public static UserResponse from(User user) {
        return new UserResponse(
                user.id(), user.handle(), user.displayName(), user.bio(), user.createdAt());
    }
}
