package com.raisetimeline.auth;

import com.raisetimeline.image.ImageUrls;
import com.raisetimeline.user.User;
import java.time.Instant;

/**
 * 画面へ返すユーザーの情報。パスワードの変換結果とメールアドレスは入れない。
 *
 * @param iconUrl アイコンの URL（署名付き。15分で切れる）。アイコンがなければ null（画面は人型のアイコンを出す）
 */
public record UserResponse(
        long id, String handle, String displayName, String bio, String iconUrl, Instant createdAt) {

    /** アイコンの URL は、キーから計算で作る（S3 にもデータベースにも聞かない）。 */
    public static UserResponse from(User user, ImageUrls urls) {
        return new UserResponse(
                user.id(),
                user.handle(),
                user.displayName(),
                user.bio(),
                urls.urlOf(user.iconKey()),
                user.createdAt());
    }
}
