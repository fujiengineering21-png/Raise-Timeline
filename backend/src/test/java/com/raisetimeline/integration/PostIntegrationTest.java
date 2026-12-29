package com.raisetimeline.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;

/** タイムラインと投稿を、本物の PostgreSQL・Spring Security・JWT を通して確かめる（機能定義書 02・03 の8章）。 */
class PostIntegrationTest extends DatabaseIntegrationTest {

    private static final String SIGNUP =
            "{\"email\":\"%s@example.com\",\"password\":\"password1\",\"handle\":\"%s\",\"displayName\":\"%s\"}";

    /** 登録して、アクセストークンを返す。 */
    private String signup(String handle) throws Exception {
        String body =
                mockMvc.perform(
                                post("/api/auth/signup")
                                        .contentType(MediaType.APPLICATION_JSON)
                                        .content(SIGNUP.formatted(handle, handle, handle + "さん")))
                        .andExpect(status().isCreated())
                        .andReturn()
                        .getResponse()
                        .getContentAsString();
        return JsonPath.read(body, "$.data.accessToken");
    }

    private long userId(String handle) {
        Long id = jdbc.queryForObject("SELECT id FROM users WHERE handle = ?", Long.class, handle);
        return Objects.requireNonNull(id, "ユーザーが見つかりません: " + handle);
    }

    private ResultActions createPost(String token, String json) throws Exception {
        return mockMvc.perform(
                post("/api/posts")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json));
    }

    private long createPost(String token) throws Exception {
        String body =
                createPost(token, "{\"body\":\"こんにちは\"}")
                        .andExpect(status().isCreated())
                        .andReturn()
                        .getResponse()
                        .getContentAsString();
        return ((Number) JsonPath.read(body, "$.data.id")).longValue();
    }

    private ResultActions timeline(String token, String query) throws Exception {
        return mockMvc.perform(
                get("/api/timeline" + query).header(HttpHeaders.AUTHORIZATION, "Bearer " + token));
    }

    private ResultActions hasNew(String token, String query) throws Exception {
        return mockMvc.perform(
                get("/api/timeline/has-new" + query)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + token));
    }

    /** SQL で投稿を count 件足す（本文は「投稿1」「投稿2」…）。 */
    private void insertPosts(long userId, int count) {
        jdbc.update(
                "INSERT INTO posts (user_id, body) SELECT ?, '投稿' || n FROM generate_series(1, ?) AS n",
                userId,
                count);
    }

    private static List<Long> ids(ResultActions result) throws Exception {
        List<Number> raw =
                JsonPath.read(
                        result.andReturn().getResponse().getContentAsString(),
                        "$.data.items[*].id");
        return raw.stream().map(Number::longValue).toList();
    }

    private static Object nextCursor(ResultActions result) throws Exception {
        return JsonPath.read(
                result.andReturn().getResponse().getContentAsString(), "$.data.nextCursor");
    }

    // ---- 投稿する（F-09） ----

    @Test
    @DisplayName("AC-301：本文だけで投稿でき、整えた本文と書いた人が返る")
    void createReturnsPost() throws Exception {
        String token = signup("taro");

        createPost(token, "{\"body\":\"  こんにちは\\r\\n\\n\\n\\n\\n世界  \"}")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.body").value("こんにちは\n\n\n世界"))
                .andExpect(jsonPath("$.data.author.handle").value("taro"))
                .andExpect(jsonPath("$.data.author.displayName").value("taroさん"))
                .andExpect(jsonPath("$.data.author.iconUrl").doesNotExist())
                .andExpect(jsonPath("$.data.imageUrl").doesNotExist())
                .andExpect(jsonPath("$.data.likeCount").value(0))
                .andExpect(jsonPath("$.data.commentCount").value(0))
                .andExpect(jsonPath("$.data.likedByMe").value(false))
                .andExpect(jsonPath("$.data.mine").value(true))
                .andExpect(jsonPath("$.data.editedAt").doesNotExist())
                .andExpect(jsonPath("$.data.createdAt").isString());
        assertThat(jdbc.queryForObject("SELECT body FROM posts", String.class))
                .isEqualTo("こんにちは\n\n\n世界");
    }

    @Test
    @DisplayName("AC-303：280字は投稿でき、281字は 400")
    void lengthBoundaries() throws Exception {
        String token = signup("taro");
        createPost(token, "{\"body\":\"" + "あ".repeat(280) + "\"}").andExpect(status().isCreated());
        createPost(token, "{\"body\":\"" + "あ".repeat(281) + "\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("VALIDATION_ERROR"))
                .andExpect(jsonPath("$.error.fields.body").value("本文は1〜280字で入力してください"));
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "{\"body\":\"   \"}",
                "{\"body\":\"\\n\\u3000\\n\"}",
                "{\"body\":\"\\u200b\"}",
                "{}"
            })
    @DisplayName("AC-304：空白だけ・見えない文字だけ・本文なしは 400")
    void blankIsBadRequest(String json) throws Exception {
        createPost(signup("taro"), json)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.body").value("本文は1〜280字で入力してください"));
        assertThat(jdbc.queryForObject("SELECT count(*) FROM posts", Integer.class)).isZero();
    }

    @Test
    @DisplayName("NUL などの制御文字は、500 ではなく 400")
    void controlCharactersAreBadRequest() throws Exception {
        createPost(signup("taro"), "{\"body\":\"こん\\u0000にちは\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.body").value("本文に使えない文字が入っています"));
    }

    @Test
    @DisplayName("AC-312：<script> は、文字のまま保存して返す")
    void scriptIsStoredAsText() throws Exception {
        createPost(signup("taro"), "{\"body\":\"<script>alert(1)</script>\"}")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.body").value("<script>alert(1)</script>"));
    }

    @Test
    @DisplayName("ログインしていなければ、投稿もタイムラインも 401")
    void requiresLogin() throws Exception {
        mockMvc.perform(
                        post("/api/posts")
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("{\"body\":\"a\"}"))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/timeline?tab=all")).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/timeline/has-new?tab=all&since=0"))
                .andExpect(status().isUnauthorized());
    }

    // ---- タイムライン（F-05・F-06・F-08） ----

    @Test
    @DisplayName("AC-201・AC-204・AC-205：45件なら 20・20・5件。3回目で nextCursor が null になる")
    void pagesThroughFortyFivePosts() throws Exception {
        String token = signup("taro");
        insertPosts(userId("taro"), 45);

        ResultActions first = timeline(token, "?tab=all").andExpect(status().isOk());
        List<Long> page1 = ids(first);
        assertThat(page1).hasSize(20).isSortedAccordingTo((a, b) -> Long.compare(b, a));
        assertThat(page1.getFirst()).isEqualTo(45L);
        assertThat(((Number) nextCursor(first)).longValue()).isEqualTo(page1.getLast());

        ResultActions second = timeline(token, "?tab=all&cursor=" + page1.getLast());
        List<Long> page2 = ids(second);
        assertThat(page2).hasSize(20);
        assertThat(page2.getFirst()).isEqualTo(page1.getLast() - 1);

        ResultActions third = timeline(token, "?tab=all&cursor=" + page2.getLast());
        assertThat(ids(third)).hasSize(5).endsWith(1L);
        assertThat(nextCursor(third)).isNull();
    }

    @Test
    @DisplayName("ちょうど20件なら、続きはない（nextCursor が null）")
    void exactlyTwentyHasNoMore() throws Exception {
        String token = signup("taro");
        insertPosts(userId("taro"), 20);
        ResultActions result = timeline(token, "?tab=all");
        assertThat(ids(result)).hasSize(20);
        assertThat(nextCursor(result)).isNull();
    }

    @Test
    @DisplayName("AC-206：読んでいる途中に投稿が増えても、同じ投稿が2回出ない・飛ばされない")
    void newPostsDoNotDuplicate() throws Exception {
        String token = signup("taro");
        insertPosts(userId("taro"), 30);
        List<Long> page1 = ids(timeline(token, "?tab=all"));

        insertPosts(userId("taro"), 5);
        List<Long> page2 = ids(timeline(token, "?tab=all&cursor=" + page1.getLast()));

        List<Long> all = new ArrayList<>(page1);
        all.addAll(page2);
        assertThat(all).doesNotHaveDuplicates().hasSize(30);
        assertThat(page2).containsExactly(10L, 9L, 8L, 7L, 6L, 5L, 4L, 3L, 2L, 1L);
    }

    @Test
    @DisplayName("「すべて」は全員の投稿。mine は自分の投稿だけ true")
    void tabsAndMine() throws Exception {
        String taro = signup("taro");
        String hanako = signup("hanako");
        long taroPost = createPost(taro);
        long hanakoPost = createPost(hanako);

        timeline(taro, "?tab=all")
                .andExpect(jsonPath("$.data.items.length()").value(2))
                .andExpect(jsonPath("$.data.items[0].id").value(hanakoPost))
                .andExpect(jsonPath("$.data.items[0].mine").value(false))
                .andExpect(jsonPath("$.data.items[1].id").value(taroPost))
                .andExpect(jsonPath("$.data.items[1].mine").value(true));
        timeline(taro, "?tab=following")
                .andExpect(jsonPath("$.data.items.length()").value(1))
                .andExpect(jsonPath("$.data.items[0].id").value(taroPost));
    }

    private void follow(String follower, String followee) {
        jdbc.update(
                "INSERT INTO follows (follower_id, followee_id) VALUES (?, ?)",
                userId(follower),
                userId(followee));
    }

    @Test
    @DisplayName("AC-202・AC-203・AC-704：「フォロー中」は、フォローした人と自分の投稿だけ")
    void followingTabShowsFolloweesAndSelf() throws Exception {
        String taro = signup("taro");
        String hanako = signup("hanako");
        String jiro = signup("jiro");
        long taroPost = createPost(taro);
        long hanakoPost = createPost(hanako);
        createPost(jiro);
        follow("taro", "hanako");
        follow("jiro", "taro");

        timeline(taro, "?tab=following")
                .andExpect(jsonPath("$.data.items.length()").value(2))
                .andExpect(jsonPath("$.data.items[0].id").value(hanakoPost))
                .andExpect(jsonPath("$.data.items[1].id").value(taroPost));
    }

    @Test
    @DisplayName("R-710：フォローをやめると、その人の投稿は「フォロー中」に出なくなる")
    void unfollowRemovesFromFollowingTab() throws Exception {
        String taro = signup("taro");
        String hanako = signup("hanako");
        createPost(hanako);
        follow("taro", "hanako");
        timeline(taro, "?tab=following").andExpect(jsonPath("$.data.items.length()").value(1));

        jdbc.update("DELETE FROM follows");
        timeline(taro, "?tab=following").andExpect(jsonPath("$.data.items.length()").value(0));
    }

    @Test
    @DisplayName("「フォロー中」も20件ずつ。続きは cursor で読む")
    void followingTabPages() throws Exception {
        String taro = signup("taro");
        signup("hanako");
        signup("jiro");
        insertPosts(userId("hanako"), 15);
        insertPosts(userId("jiro"), 15);
        insertPosts(userId("taro"), 10);
        follow("taro", "hanako");

        ResultActions first = timeline(taro, "?tab=following").andExpect(status().isOk());
        assertThat(ids(first)).hasSize(20);
        ResultActions second = timeline(taro, "?tab=following&cursor=" + nextCursor(first));
        assertThat(ids(second)).hasSize(5);
        assertThat(nextCursor(second)).isNull();
    }

    @Test
    @DisplayName("投稿が1件もなければ、空の一覧と nextCursor null")
    void emptyTimeline() throws Exception {
        ResultActions result = timeline(signup("taro"), "?tab=all").andExpect(status().isOk());
        assertThat(ids(result)).isEmpty();
        assertThat(nextCursor(result)).isNull();
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "",
                "?tab=xxx",
                "?tab=ALL",
                "?tab=all&cursor=0",
                "?tab=all&cursor=-1",
                "?tab=all&cursor=abc"
            })
    @DisplayName("02 の5章：タブの種類と続きの位置が正しくなければ 400")
    void badQueryIsBadRequest(String query) throws Exception {
        timeline(signup("taro"), query)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.error.code").value("BAD_REQUEST"));
    }

    @Test
    @DisplayName("AC-209：投稿1万件でも、最初の20件が1秒以内に出て、主キーの索引を使う")
    void tenThousandPostsAreFast() throws Exception {
        String token = signup("taro");
        insertPosts(userId("taro"), 10_000);
        jdbc.execute("ANALYZE raise_timeline_test.posts");

        long start = System.nanoTime();
        assertThat(ids(timeline(token, "?tab=all").andExpect(status().isOk()))).hasSize(20);
        assertThat(Duration.ofNanos(System.nanoTime() - start)).isLessThan(Duration.ofSeconds(1));

        List<Map<String, Object>> plan =
                jdbc.queryForList(
                        "EXPLAIN SELECT p.id FROM posts p JOIN users u ON u.id = p.user_id"
                                + " ORDER BY p.id DESC LIMIT 21");
        assertThat(plan.toString()).contains("posts_pkey").doesNotContain("Seq Scan on posts");
    }

    // ---- 新しい投稿のお知らせ ----

    @Test
    @DisplayName("ほかの人が新しく投稿したら true。自分の投稿だけなら false")
    void hasNewIgnoresOwnPosts() throws Exception {
        String taro = signup("taro");
        String hanako = signup("hanako");
        long top = createPost(taro);

        hasNew(taro, "?tab=all&since=" + top).andExpect(jsonPath("$.data.hasNew").value(false));
        createPost(taro);
        hasNew(taro, "?tab=all&since=" + top).andExpect(jsonPath("$.data.hasNew").value(false));
        createPost(hanako);
        hasNew(taro, "?tab=all&since=" + top).andExpect(jsonPath("$.data.hasNew").value(true));
    }

    @Test
    @DisplayName("投稿が1件もない画面（since=0）でも、だれかが最初の投稿をしたら true")
    void hasNewFromEmptyTimeline() throws Exception {
        String taro = signup("taro");
        String hanako = signup("hanako");

        hasNew(taro, "?tab=all&since=0")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.hasNew").value(false));
        createPost(hanako);
        hasNew(taro, "?tab=all&since=0").andExpect(jsonPath("$.data.hasNew").value(true));
    }

    @Test
    @DisplayName("「フォロー中」のお知らせは、フォローした人の新しい投稿だけ（自分とほかの人は数えない）")
    void hasNewFollowingOnlyCountsFollowees() throws Exception {
        String taro = signup("taro");
        String hanako = signup("hanako");
        String jiro = signup("jiro");
        follow("taro", "hanako");
        long top = createPost(taro);

        createPost(taro);
        createPost(jiro);
        hasNew(taro, "?tab=following&since=" + top)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.hasNew").value(false));
        hasNew(taro, "?tab=all&since=" + top).andExpect(jsonPath("$.data.hasNew").value(true));

        createPost(hanako);
        hasNew(taro, "?tab=following&since=" + top)
                .andExpect(jsonPath("$.data.hasNew").value(true));
        hasNew(taro, "?tab=following&since=0").andExpect(jsonPath("$.data.hasNew").value(true));
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "?tab=all",
                "?tab=all&since=-1",
                "?tab=all&since=abc",
                "?tab=xxx&since=0",
                "?since=0"
            })
    @DisplayName("since とタブが正しくなければ 400")
    void hasNewBadQuery(String query) throws Exception {
        hasNew(signup("taro"), query)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("BAD_REQUEST"));
    }

    // ---- 編集（F-10） ----

    @Test
    @DisplayName("AC-307・AC-308：編集すると editedAt が入り、投稿した時間と並び順は変わらない")
    void editKeepsOrder() throws Exception {
        String token = signup("taro");
        long first = createPost(token);
        long second = createPost(token);
        String createdAt =
                jdbc.queryForObject(
                        "SELECT created_at::text FROM posts WHERE id = ?", String.class, first);

        mockMvc.perform(
                        put("/api/posts/" + first)
                                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("{\"body\":\"  直した本文  \"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.body").value("直した本文"))
                .andExpect(jsonPath("$.data.editedAt").isString());

        timeline(token, "?tab=all")
                .andExpect(jsonPath("$.data.items[0].id").value(second))
                .andExpect(jsonPath("$.data.items[1].id").value(first))
                .andExpect(jsonPath("$.data.items[1].editedAt").isString());
        assertThat(
                        jdbc.queryForObject(
                                "SELECT created_at::text FROM posts WHERE id = ?",
                                String.class,
                                first))
                .isEqualTo(createdAt);
    }

    @Test
    @DisplayName("編集でも、本文のチェックは投稿と同じ")
    void editValidates() throws Exception {
        String token = signup("taro");
        long id = createPost(token);
        mockMvc.perform(
                        put("/api/posts/" + id)
                                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("{\"body\":\" \"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.body").value("本文は1〜280字で入力してください"));
    }

    @Test
    @DisplayName("AC-310：他の人の投稿は、API を直接たたいても編集・削除できない（403）")
    void cannotTouchOthersPosts() throws Exception {
        long hanakoPost = createPost(signup("hanako"));
        String taro = signup("taro");

        mockMvc.perform(
                        put("/api/posts/" + hanakoPost)
                                .header(HttpHeaders.AUTHORIZATION, "Bearer " + taro)
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("{\"body\":\"のっとり\"}"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error.code").value("FORBIDDEN"))
                .andExpect(jsonPath("$.error.message").value("この操作はできません"));
        mockMvc.perform(
                        delete("/api/posts/" + hanakoPost)
                                .header(HttpHeaders.AUTHORIZATION, "Bearer " + taro))
                .andExpect(status().isForbidden());

        assertThat(
                        jdbc.queryForObject(
                                "SELECT body FROM posts WHERE id = ?", String.class, hanakoPost))
                .isEqualTo("こんにちは");
    }

    @Test
    @DisplayName("ない投稿の編集・削除は 404 と決まった文")
    void missingPostIsNotFound() throws Exception {
        String token = signup("taro");
        mockMvc.perform(
                        put("/api/posts/999")
                                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("{\"body\":\"a\"}"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.code").value("NOT_FOUND"))
                .andExpect(jsonPath("$.error.message").value("この投稿は見つかりません。削除された可能性があります"));
        mockMvc.perform(
                        delete("/api/posts/999")
                                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                .andExpect(status().isNotFound());
    }

    // ---- 削除（F-11） ----

    @Test
    @DisplayName("自分の投稿は削除でき（204）、タイムラインから消える。2回目は 404")
    void deleteRemovesPost() throws Exception {
        String token = signup("taro");
        long id = createPost(token);

        mockMvc.perform(
                        delete("/api/posts/" + id)
                                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                .andExpect(status().isNoContent());
        assertThat(ids(timeline(token, "?tab=all"))).isEmpty();
        mockMvc.perform(
                        delete("/api/posts/" + id)
                                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                .andExpect(status().isNotFound());
    }

    // ---- 投稿1件（F-12・S-04） ----

    @Test
    @DisplayName("R-311：投稿1件を読める。他の人の投稿は mine が false")
    void getReturnsOnePost() throws Exception {
        String taro = signup("taro");
        String jiro = signup("jiro");
        long id = createPost(taro);

        mockMvc.perform(get("/api/posts/" + id).header(HttpHeaders.AUTHORIZATION, "Bearer " + taro))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.id").value(id))
                .andExpect(jsonPath("$.data.body").value("こんにちは"))
                .andExpect(jsonPath("$.data.author.handle").value("taro"))
                .andExpect(jsonPath("$.data.likedByMe").value(false))
                .andExpect(jsonPath("$.data.mine").value(true));
        mockMvc.perform(get("/api/posts/" + id).header(HttpHeaders.AUTHORIZATION, "Bearer " + jiro))
                .andExpect(jsonPath("$.data.mine").value(false));
    }

    @Test
    @DisplayName("ない投稿の1件は 404「この投稿は見つかりません。削除された可能性があります」")
    void getMissingPostIs404() throws Exception {
        String token = signup("taro");

        mockMvc.perform(get("/api/posts/999").header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.code").value("NOT_FOUND"))
                .andExpect(jsonPath("$.error.message").value("この投稿は見つかりません。削除された可能性があります"));
    }
}
