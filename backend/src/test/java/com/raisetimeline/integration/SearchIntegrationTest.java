package com.raisetimeline.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.ResultActions;

/** ユーザー検索（機能定義書 08）を、本物の PostgreSQL・Spring Security・JWT を通して確かめる。 */
class SearchIntegrationTest extends ApiIntegrationTest {

    /** SQL で人を足す（パスワードの変換をしないので速い）。 */
    private void insertUser(String handle, String displayName) {
        jdbc.update(
                "INSERT INTO users (handle, display_name, email, password_hash)"
                        + " VALUES (?, ?, ?, 'x')",
                handle,
                displayName,
                handle + "@example.com");
    }

    private ResultActions search(String token, String q) throws Exception {
        return searchUsers(token, q, null);
    }

    private static List<String> handles(ResultActions result) throws Exception {
        return read(result, "$.data.items[*].user.handle");
    }

    @Test
    @DisplayName("AC-801：ユーザーIDの一部で見つかる（ar → taro）")
    void findsByPartOfHandle() throws Exception {
        String me = signup("viewer");
        insertUser("taro", "太郎");
        insertUser("jiro", "次郎");

        assertThat(handles(search(me, "ar").andExpect(status().isOk()))).containsExactly("taro");
    }

    @Test
    @DisplayName("AC-802：表示名の一部で見つかる（太 → 山田太郎）")
    void findsByPartOfDisplayName() throws Exception {
        String me = signup("viewer");
        insertUser("yamada", "山田太郎");
        insertUser("suzuki", "鈴木花子");

        assertThat(handles(search(me, "太"))).containsExactly("yamada");
    }

    @Test
    @DisplayName("AC-803：大文字で探しても見つかる（TARO → taro）。表示名の大文字・小文字も区別しない")
    void ignoresCase() throws Exception {
        String me = signup("viewer");
        insertUser("taro", "太郎");
        insertUser("hanako", "Hanako Smith");

        assertThat(handles(search(me, "TARO"))).containsExactly("taro");
        assertThat(handles(search(me, "SMITH"))).containsExactly("hanako");
    }

    @Test
    @DisplayName("AC-804：先頭の @ と、前後の空白を取って探す（ @taro  → taro）")
    void stripsAtMarkAndSpaces() throws Exception {
        String me = signup("viewer");
        insertUser("taro", "太郎");
        insertUser("jiro", "次郎");

        assertThat(handles(search(me, "\u3000 @taro "))).containsExactly("taro");
    }

    @Test
    @DisplayName("AC-805：ID がぴったり → ID で始まる → そのほか。同じ組の中は ID の ABC 順")
    void ordersByExactThenPrefixThenHandle() throws Exception {
        String me = signup("viewer");
        insertUser("xtaro", "ほか");
        insertUser("taroa", "始まる3");
        insertUser("ataro", "ほか");
        insertUser("taro", "ぴったり");
        insertUser("taro_z", "始まる2");
        insertUser("taro_a", "始まる1");
        insertUser("jiro", "表示名に taro");

        // ABC 順は、文字の番号の順（見本と同じ）。「_」は英字より前に来る
        assertThat(handles(search(me, "taro")))
                .containsExactly("taro", "taro_a", "taro_z", "taroa", "ataro", "jiro", "xtaro");
    }

    @Test
    @DisplayName("AC-806：% や _ や \\ で探しても全員は出ない（ふつうの文字として探す）")
    void treatsWildcardsAsPlainText() throws Exception {
        String me = signup("viewer");
        insertUser("taro", "太郎");
        insertUser("jiro_1", "次郎");
        insertUser("hanako", "100%の花子");
        insertUser("saburo", "a\\b");

        assertThat(handles(search(me, "%"))).containsExactly("hanako");
        assertThat(handles(search(me, "_"))).containsExactly("jiro_1");
        // \ を逃がさないと「% で終わる名前」を探すことになり、だれも出ない。逃がせば saburo だけが出る
        assertThat(handles(search(me, "\\"))).containsExactly("saburo");
    }

    @Test
    @DisplayName("行には、表示名・自己紹介・自分か・フォローしているかが入る")
    void rowsCarryFollowStateAndMe() throws Exception {
        String me = signup("taro");
        insertUser("tarou", "太郎2");
        insertUser("taroko", "太郎子");
        jdbc.update("UPDATE users SET bio = 'よろしく' WHERE handle = 'tarou'");
        jdbc.update(
                "INSERT INTO follows (follower_id, followee_id) VALUES (?, ?)",
                userId("taro"),
                userId("tarou"));

        search(me, "taro")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.items[0].user.handle").value("taro"))
                .andExpect(jsonPath("$.data.items[0].isMe").value(true))
                .andExpect(jsonPath("$.data.items[0].isFollowing").value(false))
                .andExpect(jsonPath("$.data.items[1].user.handle").value("taroko"))
                .andExpect(jsonPath("$.data.items[1].isFollowing").value(false))
                .andExpect(jsonPath("$.data.items[2].user.handle").value("tarou"))
                .andExpect(jsonPath("$.data.items[2].user.displayName").value("太郎2"))
                .andExpect(jsonPath("$.data.items[2].user.bio").value("よろしく"))
                .andExpect(jsonPath("$.data.items[2].isMe").value(false))
                .andExpect(jsonPath("$.data.items[2].isFollowing").value(true))
                .andExpect(jsonPath("$.data.nextOffset").isEmpty());
    }

    @Test
    @DisplayName("R-807：20件ずつ。続きは何件目からで読み、最後は nextOffset が null")
    void pagesByOffset() throws Exception {
        String me = signup("viewer");
        jdbc.update(
                "INSERT INTO users (handle, display_name, email, password_hash)"
                        + " SELECT 'user' || lpad(n::text, 2, '0'), '人', 'u' || n || '@example.com', 'x'"
                        + " FROM generate_series(1, 25) AS n");

        ResultActions first = search(me, "user").andExpect(status().isOk());
        assertThat(handles(first)).hasSize(20).startsWith("user01").endsWith("user20");
        assertThat(((Number) read(first, "$.data.nextOffset")).intValue()).isEqualTo(20);

        ResultActions second =
                searchUsers(me, "user", "20")
                        .andExpect(status().isOk())
                        .andExpect(jsonPath("$.data.nextOffset").isEmpty());
        assertThat(handles(second))
                .containsExactly("user21", "user22", "user23", "user24", "user25");
    }

    @Test
    @DisplayName("08 の5章：1000件目より先は読まない（1000 を超える位置は0件）")
    void stopsAfterOneThousand() throws Exception {
        String me = signup("viewer");
        insertUser("taro", "太郎");

        searchUsers(me, "taro", "1001")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items").isEmpty())
                .andExpect(jsonPath("$.data.nextOffset").isEmpty());
        searchUsers(me, "taro", "1000")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items").isEmpty());
    }

    @Test
    @DisplayName("1000件目から始まる組を読んだら、そこで終わり（次の位置を返さない）")
    void lastPageEndsAtOneThousand() throws Exception {
        String me = signup("viewer");
        jdbc.update(
                "INSERT INTO users (handle, display_name, email, password_hash)"
                        + " SELECT 'user' || lpad(n::text, 4, '0'), '人', 'u' || n || '@example.com', 'x'"
                        + " FROM generate_series(1, 1030) AS n");

        ResultActions last =
                searchUsers(me, "user", "1000")
                        .andExpect(status().isOk())
                        .andExpect(jsonPath("$.data.nextOffset").isEmpty());
        assertThat(handles(last)).hasSize(20).startsWith("user1001");
        ResultActions before = searchUsers(me, "user", "980").andExpect(status().isOk());
        assertThat(((Number) read(before, "$.data.nextOffset")).intValue()).isEqualTo(1000);
        // 合う人がまだいても、1000 を超える位置からは読まない
        searchUsers(me, "user", "1001")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items").isEmpty())
                .andExpect(jsonPath("$.data.nextOffset").isEmpty());
    }

    @Test
    @DisplayName("08 の5章：51字は 400。50字は通る")
    void rejectsTooLongWord() throws Exception {
        String me = signup("viewer");

        search(me, "あ".repeat(51))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.error.message").value("50字以内で入力してください"));
        search(me, "あ".repeat(50)).andExpect(status().isOk());
        // 先頭の @ と前後の空白は数えない（取ってから数える）
        search(me, " @" + "a".repeat(50) + " ").andExpect(status().isOk());
        // 字数は文字の数で数える（絵文字の多くは1字。R-303 と同じ）
        search(me, "😀".repeat(50)).andExpect(status().isOk());
    }

    @Test
    @DisplayName("08 の5章：続きの位置が0以上の整数でなければ 400")
    void rejectsBadOffset() throws Exception {
        String me = signup("viewer");

        for (String offset : List.of("-1", "abc", "1.5", "")) {
            searchUsers(me, "taro", offset)
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.error.message").value("続きの位置が正しくありません"));
        }
        searchUsers(me, "taro", "0").andExpect(status().isOk());
    }

    @Test
    @DisplayName("空の言葉・@だけ・言葉なしは0件（エラーにしない）")
    void emptyWordFindsNobody() throws Exception {
        String me = signup("viewer");
        insertUser("taro", "太郎");

        for (String q : List.of("", "   ", "@", " @ ")) {
            search(me, q)
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.items").isEmpty())
                    .andExpect(jsonPath("$.data.nextOffset").isEmpty());
        }
        searchUsers(me, null, null)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items").isEmpty());
    }

    @Test
    @DisplayName("制御文字（NUL など）が入っていても、500 にならず0件")
    void controlCharactersFindNobody() throws Exception {
        String me = signup("viewer");
        insertUser("taro", "太郎");

        search(me, "ta\u0000ro")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items").isEmpty());
        search(me, "ta\nro")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items").isEmpty());
    }

    @Test
    @DisplayName("ログインしていなければ 401")
    void requiresLogin() throws Exception {
        mockMvc.perform(get("/api/search/users?q=taro")).andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName("AC-810：1万人の中からでも、1秒以内に返す")
    void searchesTenThousandUsersQuickly() throws Exception {
        String me = signup("viewer");
        jdbc.update(
                "INSERT INTO users (handle, display_name, email, password_hash)"
                        + " SELECT 'user' || n, '名前' || n || 'さん', 'u' || n || '@example.com', 'x'"
                        + " FROM generate_series(1, 10000) AS n");
        jdbc.execute("ANALYZE users");
        // 1回目は準備（SQL の組み立てなど）が入るので、測る前に1回呼ぶ
        search(me, "user9999").andExpect(status().isOk());

        for (String q : List.of("user9999", "99", "名前5", "さん", "zzz")) {
            long start = System.nanoTime();
            search(me, q).andExpect(status().isOk());
            long millis = (System.nanoTime() - start) / 1_000_000;
            assertThat(millis).as("「%s」の検索にかかった時間（ミリ秒）", q).isLessThan(1000);
        }
        assertThat(handles(search(me, "user9999"))).first().isEqualTo("user9999");
    }
}
