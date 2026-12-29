package com.raisetimeline.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.ArrayList;
import java.util.List;
import java.util.stream.LongStream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.HttpMethod;
import org.springframework.test.web.servlet.ResultActions;

/** コメント（機能定義書 05）を、本物の PostgreSQL・Spring Security・JWT を通して確かめる。 */
class CommentIntegrationTest extends ApiIntegrationTest {

    private static final String LENGTH_MESSAGE = "コメントは1〜280字で入力してください";

    private static final String POST_NOT_FOUND = "この投稿は見つかりません。削除された可能性があります";

    private String commentsUrl(long postId) {
        return "/api/posts/" + postId + "/comments";
    }

    private ResultActions comment(String token, long postId, String body) throws Exception {
        return call(HttpMethod.POST, commentsUrl(postId), token, "{\"body\":\"" + body + "\"}");
    }

    private int commentCount(long postId) {
        return count("SELECT comment_count FROM posts WHERE id = ?", postId);
    }

    // ---- 書く（F-16） ----

    @Test
    @DisplayName("AC-501：書くと 201 で、整えた本文と書いた人と、増えた数が返る")
    void createReturnsCommentAndCount() throws Exception {
        String token = signup("taro");
        long postId = insertPost(userId("taro"));

        comment(token, postId, "  こんにちは\\r\\n\\n\\n\\n\\n世界  ")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.comment.id").isNumber())
                .andExpect(jsonPath("$.data.comment.body").value("こんにちは\n\n\n世界"))
                .andExpect(jsonPath("$.data.comment.author.id").value(userId("taro")))
                .andExpect(jsonPath("$.data.comment.author.handle").value("taro"))
                .andExpect(jsonPath("$.data.comment.author.displayName").value("taroさん"))
                .andExpect(jsonPath("$.data.comment.author.iconUrl").doesNotExist())
                .andExpect(jsonPath("$.data.comment.mine").value(true))
                .andExpect(jsonPath("$.data.comment.createdAt").isString())
                .andExpect(jsonPath("$.data.commentCount").value(1));
        assertThat(commentCount(postId)).isEqualTo(1);
    }

    @Test
    @DisplayName("AC-504：280字は書け、281字は 400")
    void lengthBoundaries() throws Exception {
        String token = signup("taro");
        long postId = insertPost(userId("taro"));

        comment(token, postId, "あ".repeat(280)).andExpect(status().isCreated());
        comment(token, postId, "あ".repeat(281))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("VALIDATION_ERROR"))
                .andExpect(jsonPath("$.error.fields.body").value(LENGTH_MESSAGE));
        assertThat(commentCount(postId)).isEqualTo(1);
    }

    @ParameterizedTest
    @ValueSource(strings = {"   ", "\\n\\u3000\\n", "\\u200b"})
    @DisplayName("空白・改行・見えない文字だけは 400（字数の文）")
    void blankIsRejected(String body) throws Exception {
        String token = signup("taro");
        long postId = insertPost(userId("taro"));

        comment(token, postId, body)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.body").value(LENGTH_MESSAGE));
        assertThat(commentCount(postId)).isZero();
    }

    @Test
    @DisplayName("制御文字（改行とタブ以外）は 400「本文に使えない文字が入っています」")
    void controlCharsAreRejected() throws Exception {
        String token = signup("taro");
        long postId = insertPost(userId("taro"));

        comment(token, postId, "あ\\u0000い")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.body").value("本文に使えない文字が入っています"));
        comment(token, postId, "あ\\tい\\nう").andExpect(status().isCreated());
    }

    @Test
    @DisplayName("R-510：HTML は文字のまま保存して返す")
    void htmlIsKeptAsText() throws Exception {
        String token = signup("taro");
        long postId = insertPost(userId("taro"));

        comment(token, postId, "<script>alert(1)</script>")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.comment.body").value("<script>alert(1)</script>"));
    }

    @Test
    @DisplayName("ない投稿には書けない：404「この投稿は見つかりません。削除された可能性があります」")
    void createOnMissingPostIs404() throws Exception {
        String token = signup("taro");

        comment(token, 999, "こんにちは")
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.code").value("NOT_FOUND"))
                .andExpect(jsonPath("$.error.message").value(POST_NOT_FOUND));
        assertThat(count("SELECT count(*) FROM comments")).isZero();
    }

    // ---- 一覧（F-17） ----

    @Test
    @DisplayName("R-504：45件は古い順に 20・20・5件で読め、最後は nextCursor が null")
    void listIsOldestFirstInPages() throws Exception {
        String token = signup("taro");
        long postId = insertPost(userId("taro"));
        insertComments(postId, userId("taro"), 45);

        List<Long> all = new ArrayList<>();
        String query = "";
        List<Integer> sizes = new ArrayList<>();
        for (int i = 0; i < 3; i++) {
            ResultActions page = call(HttpMethod.GET, commentsUrl(postId) + query, token);
            page.andExpect(status().isOk());
            List<Long> ids = longs(page, "$.data.items[*].id");
            sizes.add(ids.size());
            all.addAll(ids);
            Number next = read(page, "$.data.nextCursor");
            query = next == null ? "" : "?cursor=" + next.longValue();
        }
        assertThat(sizes).containsExactly(20, 20, 5);
        assertThat(query).isEmpty();
        assertThat(all).containsExactlyElementsOf(LongStream.rangeClosed(1, 45).boxed().toList());
    }

    @Test
    @DisplayName("一覧の1件は、書いた人・本文・自分のものかを持つ")
    void listItemShape() throws Exception {
        String taro = signup("taro");
        String jiro = signup("jiro");
        long postId = insertPost(userId("taro"));
        comment(taro, postId, "太郎のコメント").andExpect(status().isCreated());
        comment(jiro, postId, "次郎のコメント").andExpect(status().isCreated());

        call(HttpMethod.GET, commentsUrl(postId), taro)
                .andExpect(jsonPath("$.data.items[0].body").value("太郎のコメント"))
                .andExpect(jsonPath("$.data.items[0].author.handle").value("taro"))
                .andExpect(jsonPath("$.data.items[0].mine").value(true))
                .andExpect(jsonPath("$.data.items[1].author.displayName").value("jiroさん"))
                .andExpect(jsonPath("$.data.items[1].mine").value(false))
                .andExpect(jsonPath("$.data.nextCursor").doesNotExist());
    }

    @Test
    @DisplayName("コメントがない投稿は、空の一覧（エラーにしない）")
    void emptyList() throws Exception {
        String token = signup("taro");
        long postId = insertPost(userId("taro"));

        call(HttpMethod.GET, commentsUrl(postId), token)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items").isEmpty());
    }

    @Test
    @DisplayName("ない投稿の一覧は 404")
    void listOnMissingPostIs404() throws Exception {
        String token = signup("taro");

        call(HttpMethod.GET, commentsUrl(999), token)
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.message").value(POST_NOT_FOUND));
    }

    @ParameterizedTest
    @ValueSource(strings = {"0", "-1", "abc"})
    @DisplayName("続きの位置が正しくないと 400")
    void invalidCursorIs400(String cursor) throws Exception {
        String token = signup("taro");
        long postId = insertPost(userId("taro"));

        call(HttpMethod.GET, commentsUrl(postId) + "?cursor=" + cursor, token)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("BAD_REQUEST"));
    }

    @Test
    @DisplayName("ログインしていないと 401")
    void requiresLogin() throws Exception {
        mockMvc.perform(get(commentsUrl(1))).andExpect(status().isUnauthorized());
    }

    // ---- 削除（F-18） ----

    @Test
    @DisplayName("AC-505：自分のコメントを消すと 200 で、減った数が返る")
    void deleteOwnComment() throws Exception {
        String token = signup("taro");
        long postId = insertPost(userId("taro"));
        comment(token, postId, "1つ目").andExpect(status().isCreated());
        long id = ((Number) read(comment(token, postId, "2つ目"), "$.data.comment.id")).longValue();

        call(HttpMethod.DELETE, "/api/comments/" + id, token)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.commentCount").value(1));
        assertThat(commentCount(postId)).isEqualTo(1);
        assertThat(count("SELECT count(*) FROM comments WHERE id = ?", id)).isZero();
    }

    @Test
    @DisplayName("AC-507：他の人のコメントは、投稿した人でも消せない（403）")
    void cannotDeleteOthersComment() throws Exception {
        String taro = signup("taro");
        String jiro = signup("jiro");
        long postId = insertPost(userId("taro"));
        long id =
                ((Number) read(comment(jiro, postId, "次郎のコメント"), "$.data.comment.id")).longValue();

        call(HttpMethod.DELETE, "/api/comments/" + id, taro)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error.code").value("FORBIDDEN"))
                .andExpect(jsonPath("$.error.message").value("この操作はできません"));
        assertThat(count("SELECT count(*) FROM comments")).isEqualTo(1);
        assertThat(commentCount(postId)).isEqualTo(1);
    }

    @Test
    @DisplayName("ないコメントの削除は 404")
    void deleteMissingCommentIs404() throws Exception {
        String token = signup("taro");

        call(HttpMethod.DELETE, "/api/comments/999", token)
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.code").value("NOT_FOUND"));
    }

    // ---- 投稿を消したとき ----

    @Test
    @DisplayName("AC-508：投稿を消すと、そのいいねとコメントも消える")
    void deletingPostRemovesLikesAndComments() throws Exception {
        String token = signup("taro");
        long postId = insertPost(userId("taro"));
        long other = insertPost(userId("taro"));
        comment(token, postId, "消える").andExpect(status().isCreated());
        comment(token, other, "残る").andExpect(status().isCreated());
        call(HttpMethod.POST, "/api/posts/" + postId + "/like", token).andExpect(status().isOk());
        call(HttpMethod.POST, "/api/posts/" + other + "/like", token).andExpect(status().isOk());

        call(HttpMethod.DELETE, "/api/posts/" + postId, token).andExpect(status().isNoContent());

        assertThat(count("SELECT count(*) FROM comments WHERE post_id = ?", postId)).isZero();
        assertThat(count("SELECT count(*) FROM likes WHERE post_id = ?", postId)).isZero();
        assertThat(count("SELECT count(*) FROM comments")).isEqualTo(1);
        assertThat(count("SELECT count(*) FROM likes")).isEqualTo(1);
    }
}
