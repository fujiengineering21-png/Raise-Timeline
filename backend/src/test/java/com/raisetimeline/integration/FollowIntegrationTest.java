package com.raisetimeline.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.HttpMethod;
import org.springframework.test.web.servlet.ResultActions;

/** フォロー（機能定義書 07）を、本物の PostgreSQL・Spring Security・JWT を通して確かめる。 */
class FollowIntegrationTest extends ApiIntegrationTest {

    private static String followUrl(String handle) {
        return "/api/users/" + handle + "/follow";
    }

    private int followerCount(String handle) {
        return count(
                "SELECT count(*) FROM follows f JOIN users u ON u.id = f.followee_id WHERE u.handle = ?",
                handle);
    }

    private int followingCount(String handle) {
        return count(
                "SELECT count(*) FROM follows f JOIN users u ON u.id = f.follower_id WHERE u.handle = ?",
                handle);
    }

    /** SQL で follower が followee をフォローする。 */
    private void insertFollow(String follower, String followee) {
        jdbc.update(
                "INSERT INTO follows (follower_id, followee_id) VALUES (?, ?)",
                userId(follower),
                userId(followee));
    }

    @Test
    @DisplayName("AC-701・AC-702：フォローすると、相手のフォロワー数と自分のフォロー数が1増える")
    void followIncrementsBothCounts() throws Exception {
        String taro = signup("taro");
        signup("hanako");

        call(HttpMethod.POST, followUrl("hanako"), taro)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.following").value(true))
                .andExpect(jsonPath("$.data.followerCount").value(1));
        assertThat(followerCount("hanako")).isEqualTo(1);
        assertThat(followingCount("taro")).isEqualTo(1);
    }

    @Test
    @DisplayName("もうフォロー中の人をもう一度フォローしても、数は増えず、エラーにもならない")
    void followTwiceCountsOnce() throws Exception {
        String taro = signup("taro");
        signup("hanako");

        call(HttpMethod.POST, followUrl("hanako"), taro).andExpect(status().isOk());
        call(HttpMethod.POST, followUrl("hanako"), taro)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.following").value(true))
                .andExpect(jsonPath("$.data.followerCount").value(1));
        assertThat(followerCount("hanako")).isEqualTo(1);
    }

    @Test
    @DisplayName("AC-703：やめると、どちらの数も1減る。まだのやめるは、何も変えずに今の数を返す")
    void unfollowDecrements() throws Exception {
        String taro = signup("taro");
        String jiro = signup("jiro");
        signup("hanako");
        call(HttpMethod.POST, followUrl("hanako"), taro).andExpect(status().isOk());

        call(HttpMethod.DELETE, followUrl("hanako"), jiro)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.following").value(false))
                .andExpect(jsonPath("$.data.followerCount").value(1));
        call(HttpMethod.DELETE, followUrl("hanako"), taro)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.following").value(false))
                .andExpect(jsonPath("$.data.followerCount").value(0));
        assertThat(followerCount("hanako")).isZero();
        assertThat(followingCount("taro")).isZero();
    }

    @Test
    @DisplayName("AC-707：同じ人を同時に何回フォローしても、1回だけになる")
    void concurrentFollowCountsOnce() throws Exception {
        String taro = signup("taro");
        signup("hanako");

        CountDownLatch start = new CountDownLatch(1);
        List<Future<Integer>> results = new ArrayList<>();
        try (ExecutorService pool = Executors.newFixedThreadPool(8)) {
            for (int i = 0; i < 8; i++) {
                results.add(
                        pool.submit(() -> {
                            start.await();
                            return call(HttpMethod.POST, followUrl("hanako"), taro)
                                    .andReturn()
                                    .getResponse()
                                    .getStatus();
                        }));
            }
            start.countDown();
        }
        for (Future<Integer> result : results) {
            assertThat(result.get()).isEqualTo(200);
        }
        assertThat(followerCount("hanako")).isEqualTo(1);
    }

    @Test
    @DisplayName("AC-706：API を直接たたいても、自分はフォローできない（400）")
    void cannotFollowSelf() throws Exception {
        String taro = signup("taro");

        call(HttpMethod.POST, followUrl("taro"), taro)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("BAD_REQUEST"))
                .andExpect(jsonPath("$.error.message").value("自分をフォローすることはできません"));
        call(HttpMethod.DELETE, followUrl("taro"), taro).andExpect(status().isBadRequest());
        assertThat(count("SELECT count(*) FROM follows")).isZero();
    }

    @Test
    @DisplayName("いない人のフォロー・やめるは 404「このユーザーは見つかりません」")
    void missingUserIs404() throws Exception {
        String taro = signup("taro");

        call(HttpMethod.POST, followUrl("nobody"), taro)
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.code").value("NOT_FOUND"))
                .andExpect(jsonPath("$.error.message").value("このユーザーは見つかりません"));
        call(HttpMethod.DELETE, followUrl("nobody"), taro).andExpect(status().isNotFound());
    }

    @Test
    @DisplayName("ログインしていなければ 401")
    void requiresLogin() throws Exception {
        signup("hanako");
        mockMvc.perform(post(followUrl("hanako"))).andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName("R-709：一覧は新しくフォローした順。行に名前・自己紹介と、見ている人がフォロー中か")
    void followListsAreNewestFirstWithViewerState() throws Exception {
        String taro = signup("taro");
        signup("hanako");
        signup("jiro");
        signup("saburo");
        jdbc.update("UPDATE users SET bio = '一行目' || chr(10) || '二行目' WHERE handle = 'jiro'");
        insertFollow("hanako", "jiro");
        insertFollow("hanako", "saburo");
        insertFollow("hanako", "taro");
        insertFollow("taro", "jiro");

        call(HttpMethod.GET, "/api/users/hanako/following", taro)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items.length()").value(3))
                .andExpect(jsonPath("$.data.items[0].user.handle").value("taro"))
                .andExpect(jsonPath("$.data.items[0].isMe").value(true))
                .andExpect(jsonPath("$.data.items[0].isFollowing").value(false))
                .andExpect(jsonPath("$.data.items[1].user.handle").value("saburo"))
                .andExpect(jsonPath("$.data.items[1].isMe").value(false))
                .andExpect(jsonPath("$.data.items[1].isFollowing").value(false))
                .andExpect(jsonPath("$.data.items[2].user.handle").value("jiro"))
                .andExpect(jsonPath("$.data.items[2].user.displayName").value("jiroさん"))
                .andExpect(jsonPath("$.data.items[2].user.bio").value("一行目\n二行目"))
                .andExpect(jsonPath("$.data.items[2].user.iconUrl").isEmpty())
                .andExpect(jsonPath("$.data.items[2].isFollowing").value(true))
                .andExpect(jsonPath("$.data.nextCursor").isEmpty());

        call(HttpMethod.GET, "/api/users/jiro/followers", taro)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items.length()").value(2))
                .andExpect(jsonPath("$.data.items[0].user.handle").value("taro"))
                .andExpect(jsonPath("$.data.items[0].isMe").value(true))
                .andExpect(jsonPath("$.data.items[1].user.handle").value("hanako"))
                .andExpect(jsonPath("$.data.items[1].isFollowing").value(false));
    }

    @Test
    @DisplayName("一覧は20件ずつ。続きは cursor で読み、同じ人が2回出ない")
    void followListPages() throws Exception {
        String taro = signup("taro");
        for (int i = 0; i < 25; i++) {
            signup("user" + i);
            insertFollow("user" + i, "taro");
        }

        ResultActions first = call(HttpMethod.GET, "/api/users/taro/followers", taro);
        List<String> page1 = read(first, "$.data.items[*].user.handle");
        Number cursor = read(first, "$.data.nextCursor");
        assertThat(page1).hasSize(20).startsWith("user24");

        ResultActions second =
                call(HttpMethod.GET, "/api/users/taro/followers?cursor=" + cursor, taro);
        List<String> page2 = read(second, "$.data.items[*].user.handle");
        assertThat(page2).containsExactly("user4", "user3", "user2", "user1", "user0");
        assertThat(page1).doesNotContainAnyElementsOf(page2);
        second.andExpect(jsonPath("$.data.nextCursor").isEmpty());
    }

    @Test
    @DisplayName("一覧：いない人は 404、空なら空の一覧")
    void followListEdges() throws Exception {
        String taro = signup("taro");

        call(HttpMethod.GET, "/api/users/nobody/following", taro)
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.message").value("このユーザーは見つかりません"));
        call(HttpMethod.GET, "/api/users/taro/followers", taro)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items.length()").value(0));
    }

    @ParameterizedTest
    @ValueSource(strings = {"0", "-1", "abc", "1.5"})
    @DisplayName("07 の5章：一覧の続きの位置は1以上の整数だけ。それ以外は 400")
    void invalidCursorIs400(String cursor) throws Exception {
        String taro = signup("taro");

        call(HttpMethod.GET, "/api/users/taro/following?cursor=" + cursor, taro)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.message").value("続きの位置が正しくありません"));
    }

    @Test
    @DisplayName("表でも、同じ組と自分自身は入れられない（R-707・R-703）")
    void tableRejectsDuplicateAndSelf() {
        jdbc.update(
                "INSERT INTO users (handle, display_name, email, password_hash)"
                        + " VALUES ('taro', '太郎', 'taro@example.com', 'x'),"
                        + " ('hanako', '花子', 'hanako@example.com', 'x')");
        insertFollow("taro", "hanako");

        assertThatThrownBy(() -> insertFollow("taro", "hanako"))
                .hasMessageContaining("uq_follows_pair");
        assertThatThrownBy(() -> insertFollow("taro", "taro"))
                .hasMessageContaining("ck_follows_not_self");
    }
}
