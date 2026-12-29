package com.raisetimeline.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.http.HttpMethod;
import org.springframework.test.web.servlet.ResultActions;

/** プロフィール（機能定義書 06）を、本物の PostgreSQL・Spring Security・JWT を通して確かめる。 */
class ProfileIntegrationTest extends ApiIntegrationTest {

    private void insertFollow(String follower, String followee) {
        jdbc.update(
                "INSERT INTO follows (follower_id, followee_id) VALUES (?, ?)",
                userId(follower),
                userId(followee));
    }

    private ResultActions updateProfile(String token, String json) throws Exception {
        return call(HttpMethod.PUT, "/api/users/me", token, json);
    }

    /** JSON の文字列にする。" と \ を逃がし、改行などの制御文字は \\uXXXX の形にする。 */
    private static String json(String value) {
        StringBuilder out = new StringBuilder("\"");
        for (char c : value.toCharArray()) {
            if (c == '"' || c == '\\') {
                out.append('\\').append(c);
            } else if (c < 0x20) {
                out.append("\\u%04x".formatted((int) c));
            } else {
                out.append(c);
            }
        }
        return out.append('"').toString();
    }

    private static String profileJson(String displayName, String bio) {
        return "{\"displayName\":" + json(displayName) + ",\"bio\":" + json(bio) + "}";
    }

    @Test
    @DisplayName("AC-602・R-601：名前・ID・自己紹介・登録日と、フォロー数・フォロワー数・投稿の数")
    void showsProfileWithCounts() throws Exception {
        String taro = signup("taro");
        signup("hanako");
        signup("jiro");
        jdbc.update("UPDATE users SET bio = 'よろしく' WHERE handle = 'hanako'");
        insertFollow("hanako", "jiro");
        insertFollow("jiro", "hanako");
        insertFollow("taro", "hanako");
        insertPost(userId("hanako"));
        insertPost(userId("hanako"));
        insertPost(userId("taro"));

        call(HttpMethod.GET, "/api/users/hanako", taro)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.user.handle").value("hanako"))
                .andExpect(jsonPath("$.data.user.displayName").value("hanakoさん"))
                .andExpect(jsonPath("$.data.user.bio").value("よろしく"))
                .andExpect(jsonPath("$.data.user.iconUrl").isEmpty())
                .andExpect(jsonPath("$.data.user.createdAt").isNotEmpty())
                .andExpect(jsonPath("$.data.isMe").value(false))
                .andExpect(jsonPath("$.data.isFollowing").value(true))
                .andExpect(jsonPath("$.data.followingCount").value(1))
                .andExpect(jsonPath("$.data.followerCount").value(2))
                .andExpect(jsonPath("$.data.postCount").value(2));
    }

    @Test
    @DisplayName("AC-610：自分のプロフィールは isMe が true で、フォローしていない扱い")
    void ownProfileIsMe() throws Exception {
        String taro = signup("taro");

        call(HttpMethod.GET, "/api/users/taro", taro)
                .andExpect(jsonPath("$.data.isMe").value(true))
                .andExpect(jsonPath("$.data.isFollowing").value(false))
                .andExpect(jsonPath("$.data.followingCount").value(0))
                .andExpect(jsonPath("$.data.followerCount").value(0))
                .andExpect(jsonPath("$.data.postCount").value(0));
    }

    @Test
    @DisplayName("AC-609：いない ID は 404「このユーザーは見つかりません」")
    void missingUserIs404() throws Exception {
        String taro = signup("taro");

        call(HttpMethod.GET, "/api/users/nobody", taro)
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.code").value("NOT_FOUND"))
                .andExpect(jsonPath("$.error.message").value("このユーザーは見つかりません"));
        call(HttpMethod.GET, "/api/users/nobody/posts", taro).andExpect(status().isNotFound());
    }

    @Test
    @DisplayName("AC-603：その人の投稿だけが、新しい順に20件ずつ出る。likedByMe も入る")
    void userPostsAreOnlyThatUsersNewestFirst() throws Exception {
        String taro = signup("taro");
        signup("hanako");
        long hanakoId = userId("hanako");
        insertPost(userId("taro"));
        for (int i = 0; i < 22; i++) {
            insertPost(hanakoId);
        }
        long newest = count("SELECT max(id) FROM posts WHERE user_id = ?", hanakoId);
        jdbc.update("INSERT INTO likes (user_id, post_id) VALUES (?, ?)", userId("taro"), newest);

        ResultActions first = call(HttpMethod.GET, "/api/users/hanako/posts", taro);
        first.andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items.length()").value(20))
                .andExpect(jsonPath("$.data.items[0].id").value(newest))
                .andExpect(jsonPath("$.data.items[0].likedByMe").value(true))
                .andExpect(jsonPath("$.data.items[0].mine").value(false));
        List<String> handles = read(first, "$.data.items[*].author.handle");
        assertThat(handles).containsOnly("hanako");
        Number cursor = read(first, "$.data.nextCursor");

        ResultActions second =
                call(HttpMethod.GET, "/api/users/hanako/posts?cursor=" + cursor, taro);
        List<Long> rest = longs(second, "$.data.items[*].id");
        assertThat(rest).hasSize(2).allMatch(id -> id < cursor.longValue());
        second.andExpect(jsonPath("$.data.nextCursor").isEmpty());
    }

    @Test
    @DisplayName("AC-604・AC-605：表示名と自己紹介を直せて、過去の投稿の名前も変わる")
    void updatesProfileAndPastPosts() throws Exception {
        String taro = signup("taro");
        long postId = insertPost(userId("taro"));

        updateProfile(taro, profileJson("  新しい太郎  ", "  一行目\r\n\n\n\n\n二行目  "))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.handle").value("taro"))
                .andExpect(jsonPath("$.data.displayName").value("新しい太郎"))
                .andExpect(jsonPath("$.data.bio").value("一行目\n\n\n二行目"));

        call(HttpMethod.GET, "/api/posts/" + postId, taro)
                .andExpect(jsonPath("$.data.author.displayName").value("新しい太郎"));
        call(HttpMethod.GET, "/api/auth/me", taro)
                .andExpect(jsonPath("$.data.displayName").value("新しい太郎"))
                .andExpect(jsonPath("$.data.bio").value("一行目\n\n\n二行目"));
    }

    @Test
    @DisplayName("自己紹介は空でもよい。50字の表示名と160字の自己紹介は通る")
    void acceptsLimits() throws Exception {
        String taro = signup("taro");

        updateProfile(taro, profileJson("あ".repeat(50), "い".repeat(160)))
                .andExpect(status().isOk());
        updateProfile(taro, profileJson("太郎", "")).andExpect(status().isOk());
        assertThat(count("SELECT char_length(bio) FROM users WHERE handle = 'taro'")).isZero();
        // 自己紹介を送らなければ、空にする
        updateProfile(taro, profileJson("太郎", "よろしく")).andExpect(status().isOk());
        updateProfile(taro, "{\"displayName\":\"太郎\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.bio").value(""));
    }

    @ParameterizedTest
    @CsvSource(
            delimiter = '|',
            value = {
                "''|ok|displayName|表示名は1〜50字で入力してください",
                "'   '|ok|displayName|表示名は1〜50字で入力してください",
                "51|ok|displayName|表示名は1〜50字で入力してください",
                "太郎|161|bio|自己紹介は160字以内で入力してください",
            })
    @DisplayName("AC-607：表示名が空・空白だけ・51字、自己紹介が161字は 400 で、保存しない")
    void rejectsInvalid(String name, String bio, String field, String message) throws Exception {
        String taro = signup("taro");
        String displayName = "51".equals(name) ? "あ".repeat(51) : name;
        String bioText = "161".equals(bio) ? "い".repeat(161) : bio;

        updateProfile(taro, profileJson(displayName, bioText))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("VALIDATION_ERROR"))
                .andExpect(jsonPath("$.error.fields." + field).value(message));
        assertThat(
                        count(
                                "SELECT count(*) FROM users WHERE handle = 'taro' AND display_name = 'taroさん'"))
                .isEqualTo(1);
    }

    @Test
    @DisplayName("制御文字は、表示名・自己紹介とも 400（自己紹介の改行は通る）")
    void rejectsControlChars() throws Exception {
        String taro = signup("taro");

        updateProfile(taro, profileJson("太\u0007郎", ""))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.displayName").value("表示名に使えない文字が入っています"));
        updateProfile(taro, profileJson("太郎", "あ\u0000い"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.bio").value("自己紹介に使えない文字が入っています"));
    }

    @Test
    @DisplayName("AC-606：ユーザーIDは送っても変わらない。直すのはログインした本人だけ")
    void handleCannotChange() throws Exception {
        String taro = signup("taro");
        signup("hanako");

        updateProfile(taro, "{\"displayName\":\"太郎\",\"bio\":\"\",\"handle\":\"hanako2\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.handle").value("taro"));
        assertThat(count("SELECT count(*) FROM users WHERE handle = 'hanako2'")).isZero();
        assertThat(count("SELECT count(*) FROM users WHERE display_name = 'hanakoさん'"))
                .isEqualTo(1);
    }
}
