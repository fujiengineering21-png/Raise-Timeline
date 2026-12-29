package com.raisetimeline.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpMethod;

/**
 * N+1 問題の見張り（DB設計 4.3〜4.6）。
 *
 * <p>1回の呼び出しで MyBatis が動かした SQL の回数を数える。件数を変えても回数が同じなら、
 * 1件ずつデータベースへ取りに行っていない。回数そのものも決めておき、増えたら気づけるようにする。
 */
class QueryCountIntegrationTest extends ApiIntegrationTest {

    @Autowired private SqlCounter sqlCounter;

    /** 投稿を count 件足し、どれにも2人がいいねする。 */
    private void insertLikedPosts(long authorId, long otherId, int count) {
        for (int i = 0; i < count; i++) {
            long postId = insertPost(authorId);
            jdbc.update(
                    "INSERT INTO likes (user_id, post_id) VALUES (?, ?), (?, ?)",
                    authorId,
                    postId,
                    otherId,
                    postId);
        }
    }

    private int sqlCountOf(HttpMethod method, String url, String token) throws Exception {
        sqlCounter.reset();
        call(method, url, token).andExpect(status().is2xxSuccessful());
        return sqlCounter.count();
    }

    @Test
    @DisplayName("タイムライン：5件でも20件でも、SQL は1回（いいねしたかも同じ SQL で読む）")
    void timelineUsesOneQuery() throws Exception {
        String taro = signup("taro");
        signup("jiro");
        insertLikedPosts(userId("taro"), userId("jiro"), 5);

        int few = sqlCountOf(HttpMethod.GET, "/api/timeline?tab=all", taro);
        insertLikedPosts(userId("jiro"), userId("taro"), 20);
        int many = sqlCountOf(HttpMethod.GET, "/api/timeline?tab=all", taro);

        assertThat(few).isEqualTo(1);
        assertThat(many).isEqualTo(few);
        // 20件とも、taro がいいねした投稿。1回の SQL で、どれも likedByMe が true になっている
        List<Boolean> liked =
                read(
                        call(HttpMethod.GET, "/api/timeline?tab=all", taro),
                        "$.data.items[*].likedByMe");
        assertThat(liked).hasSize(20).containsOnly(true);
    }

    @Test
    @DisplayName("コメントの一覧：3件でも20件でも、SQL は2回（投稿があるか＋一覧）")
    void commentListUsesFixedQueries() throws Exception {
        String taro = signup("taro");
        long few = insertPost(userId("taro"));
        long many = insertPost(userId("taro"));
        insertComments(few, userId("taro"), 3);
        insertComments(many, userId("taro"), 20);

        int fewCount = sqlCountOf(HttpMethod.GET, "/api/posts/" + few + "/comments", taro);
        int manyCount = sqlCountOf(HttpMethod.GET, "/api/posts/" + many + "/comments", taro);

        assertThat(fewCount).isEqualTo(2);
        assertThat(manyCount).isEqualTo(fewCount);
    }

    @Test
    @DisplayName("投稿1件：いいねやコメントの数によらず、SQL は1回")
    void postDetailUsesOneQuery() throws Exception {
        String taro = signup("taro");
        signup("jiro");
        long postId = insertPost(userId("taro"));
        insertComments(postId, userId("taro"), 5);

        assertThat(sqlCountOf(HttpMethod.GET, "/api/posts/" + postId, taro)).isEqualTo(1);
    }

    @Test
    @DisplayName("いいね・取り消しは、1回の押しで SQL 2回（もう押してあっても同じ）")
    void likeUsesTwoQueries() throws Exception {
        String taro = signup("taro");
        long postId = insertPost(userId("taro"));
        String url = "/api/posts/" + postId + "/like";

        assertThat(sqlCountOf(HttpMethod.POST, url, taro)).isEqualTo(2);
        assertThat(sqlCountOf(HttpMethod.POST, url, taro)).isEqualTo(2);
        assertThat(sqlCountOf(HttpMethod.DELETE, url, taro)).isEqualTo(2);
        assertThat(sqlCountOf(HttpMethod.DELETE, url, taro)).isEqualTo(2);
    }

    @Test
    @DisplayName("コメントを書く・消すは、決まった回数（書く2回・消す2回）")
    void commentWritesUseFixedQueries() throws Exception {
        String taro = signup("taro");
        long postId = insertPost(userId("taro"));

        sqlCounter.reset();
        String body =
                call(
                                HttpMethod.POST,
                                "/api/posts/" + postId + "/comments",
                                taro,
                                "{\"body\":\"こんにちは\"}")
                        .andExpect(status().isCreated())
                        .andReturn()
                        .getResponse()
                        .getContentAsString();
        assertThat(sqlCounter.count()).isEqualTo(2);

        long id = ((Number) JsonPath.read(body, "$.data.comment.id")).longValue();
        assertThat(sqlCountOf(HttpMethod.DELETE, "/api/comments/" + id, taro)).isEqualTo(2);
    }
}
