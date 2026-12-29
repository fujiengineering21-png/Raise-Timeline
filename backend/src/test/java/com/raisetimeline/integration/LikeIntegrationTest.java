package com.raisetimeline.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.raisetimeline.like.LikeService;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpMethod;

/** いいね（機能定義書 04）を、本物の PostgreSQL・Spring Security・JWT を通して確かめる。 */
class LikeIntegrationTest extends ApiIntegrationTest {

    @Autowired private LikeService likeService;

    private String likeUrl(long postId) {
        return "/api/posts/" + postId + "/like";
    }

    private int likeCount(long postId) {
        return count("SELECT like_count FROM posts WHERE id = ?", postId);
    }

    @Test
    @DisplayName("AC-401・AC-408：押すと1増え、自分の投稿にもいいねできる")
    void likeIncrements() throws Exception {
        String token = signup("taro");
        long postId = insertPost(userId("taro"));

        call(HttpMethod.POST, likeUrl(postId), token)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.liked").value(true))
                .andExpect(jsonPath("$.data.likeCount").value(1));
        assertThat(likeCount(postId)).isEqualTo(1);
        assertThat(count("SELECT count(*) FROM likes")).isEqualTo(1);
    }

    @Test
    @DisplayName("AC-405：もう押してある投稿をもう一度押しても、数は増えず、エラーにもならない")
    void likeTwiceCountsOnce() throws Exception {
        String token = signup("taro");
        long postId = insertPost(userId("taro"));

        call(HttpMethod.POST, likeUrl(postId), token).andExpect(status().isOk());
        call(HttpMethod.POST, likeUrl(postId), token)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.liked").value(true))
                .andExpect(jsonPath("$.data.likeCount").value(1));
        assertThat(likeCount(postId)).isEqualTo(1);
    }

    @Test
    @DisplayName("AC-402：取り消すと1減る。まだ押していない取り消しは、何も変えずに今の数を返す")
    void unlikeDecrements() throws Exception {
        String taro = signup("taro");
        String jiro = signup("jiro");
        long postId = insertPost(userId("taro"));
        call(HttpMethod.POST, likeUrl(postId), taro).andExpect(status().isOk());

        call(HttpMethod.DELETE, likeUrl(postId), jiro)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.liked").value(false))
                .andExpect(jsonPath("$.data.likeCount").value(1));
        call(HttpMethod.DELETE, likeUrl(postId), taro)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.liked").value(false))
                .andExpect(jsonPath("$.data.likeCount").value(0));
        call(HttpMethod.DELETE, likeUrl(postId), taro)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.likeCount").value(0));
        assertThat(likeCount(postId)).isZero();
        assertThat(count("SELECT count(*) FROM likes")).isZero();
    }

    @Test
    @DisplayName("AC-403・AC-404：タイムラインと投稿1件で、自分が押したかが人ごとに正しく、数は同じ")
    void likedByMeIsPerViewer() throws Exception {
        String taro = signup("taro");
        String jiro = signup("jiro");
        long liked = insertPost(userId("taro"));
        long notLiked = insertPost(userId("taro"));
        call(HttpMethod.POST, likeUrl(liked), taro).andExpect(status().isOk());

        call(HttpMethod.GET, "/api/timeline?tab=all", taro)
                .andExpect(jsonPath("$.data.items[0].id").value(notLiked))
                .andExpect(jsonPath("$.data.items[0].likedByMe").value(false))
                .andExpect(jsonPath("$.data.items[1].id").value(liked))
                .andExpect(jsonPath("$.data.items[1].likedByMe").value(true))
                .andExpect(jsonPath("$.data.items[1].likeCount").value(1));
        call(HttpMethod.GET, "/api/timeline?tab=all", jiro)
                .andExpect(jsonPath("$.data.items[1].likedByMe").value(false))
                .andExpect(jsonPath("$.data.items[1].likeCount").value(1));
        call(HttpMethod.GET, "/api/posts/" + liked, taro)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.likedByMe").value(true));
        call(HttpMethod.GET, "/api/posts/" + liked, jiro)
                .andExpect(jsonPath("$.data.likedByMe").value(false))
                .andExpect(jsonPath("$.data.likeCount").value(1));
    }

    @Test
    @DisplayName("ない投稿へのいいね・取り消しは 404「この投稿は削除されました」（04 の6章）")
    void missingPostIs404() throws Exception {
        String token = signup("taro");

        call(HttpMethod.POST, likeUrl(999), token)
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.code").value("NOT_FOUND"))
                .andExpect(jsonPath("$.error.message").value("この投稿は削除されました"));
        call(HttpMethod.DELETE, likeUrl(999), token)
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.message").value("この投稿は削除されました"));
        assertThat(count("SELECT count(*) FROM likes")).isZero();
    }

    @Test
    @DisplayName("ログインしていないと 401")
    void requiresLogin() throws Exception {
        mockMvc.perform(post(likeUrl(1))).andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName("AC-406：10人が同時に押すと、数がちょうど10増える")
    void parallelLikesFromManyUsers() throws Exception {
        List<Long> users = new ArrayList<>();
        for (int i = 0; i < 10; i++) {
            signup("user" + i);
            users.add(userId("user" + i));
        }
        long postId = insertPost(users.getFirst());

        List<Integer> counts = runTogether(users, postId);

        assertThat(likeCount(postId)).isEqualTo(10);
        assertThat(counts).allSatisfy(c -> assertThat(c).isBetween(1, 10));
        assertThat(count("SELECT count(*) FROM likes")).isEqualTo(10);
    }

    @Test
    @DisplayName("AC-405：同じ人が同時に10回押しても、1人分しか数えない")
    void parallelLikesFromSameUser() throws Exception {
        signup("taro");
        long taro = userId("taro");
        long postId = insertPost(taro);

        List<Integer> counts = runTogether(Collections.nCopies(10, taro), postId);

        assertThat(likeCount(postId)).isEqualTo(1);
        assertThat(counts).containsOnly(1);
        assertThat(count("SELECT count(*) FROM likes")).isEqualTo(1);
    }

    /** userIds の人が、同じ投稿に同時にいいねする。返った数を集める。 */
    private List<Integer> runTogether(List<Long> userIds, long postId) throws Exception {
        CountDownLatch start = new CountDownLatch(1);
        List<Future<Integer>> results = new ArrayList<>();
        try (ExecutorService pool = Executors.newFixedThreadPool(8)) {
            for (long userId : userIds) {
                results.add(
                        pool.submit(() -> {
                            start.await();
                            return likeService.like(userId, postId).likeCount();
                        }));
            }
            start.countDown();
        }
        List<Integer> counts = new ArrayList<>();
        for (Future<Integer> result : results) {
            counts.add(result.get());
        }
        return counts;
    }
}
