package com.raisetimeline.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.raisetimeline.image.TestImages;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpMethod;
import org.springframework.mock.web.MockMultipartFile;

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
    @DisplayName("画像とアイコンの URL は計算で作る。20件とも画像つきでも、SQL は1回で、S3 にも聞かない")
    void imageUrlsNeedNoExtraQueries() throws Exception {
        String taro = signup("taro");
        signup("jiro");
        insertLikedPosts(userId("jiro"), userId("taro"), 20);
        jdbc.update("UPDATE posts SET image_key = 'posts/' || id || '.jpg'");
        jdbc.update("UPDATE users SET icon_key = 'icons/' || handle || '.jpg'");

        assertThat(sqlCountOf(HttpMethod.GET, "/api/timeline?tab=all", taro)).isEqualTo(1);
        List<String> urls =
                read(
                        call(HttpMethod.GET, "/api/timeline?tab=all", taro),
                        "$.data.items[*].imageUrl");
        assertThat(urls).hasSize(20).allMatch(url -> url.startsWith("https://images.test/posts/"));
        List<String> icons =
                read(
                        call(HttpMethod.GET, "/api/timeline?tab=all", taro),
                        "$.data.items[*].author.iconUrl");
        assertThat(icons).containsOnly("https://images.test/icons/jiro.jpg?X-Amz-Expires=900");
        // 読むだけなので、置く・消すは一度も起きない
        assertThat(images().keys()).isEmpty();
        assertThat(images().deletedKeys()).isEmpty();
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

    /** follower が followee をフォローする（SQL で直接）。 */
    private void insertFollow(long followerId, long followeeId) {
        jdbc.update(
                "INSERT INTO follows (follower_id, followee_id) VALUES (?, ?)",
                followerId,
                followeeId);
    }

    /** count 人を登録して、hanako にフォローさせる。偶数番目の人は、taro もフォローする。 */
    private void insertFollowees(int from, int count) throws Exception {
        for (int i = from; i < from + count; i++) {
            signup("user" + i);
            insertFollow(userId("hanako"), userId("user" + i));
            insertFollow(userId("user" + i), userId("hanako"));
            if (i % 2 == 0) {
                insertFollow(userId("taro"), userId("user" + i));
            }
        }
    }

    @Test
    @DisplayName("フォロー中・フォロワーの一覧：3人でも20人でも、SQL は2回（人がいるか＋一覧）")
    void followListsUseFixedQueries() throws Exception {
        String taro = signup("taro");
        signup("hanako");
        insertFollowees(0, 3);

        int fewFollowing = sqlCountOf(HttpMethod.GET, "/api/users/hanako/following", taro);
        int fewFollowers = sqlCountOf(HttpMethod.GET, "/api/users/hanako/followers", taro);
        insertFollowees(3, 17);
        int manyFollowing = sqlCountOf(HttpMethod.GET, "/api/users/hanako/following", taro);
        int manyFollowers = sqlCountOf(HttpMethod.GET, "/api/users/hanako/followers", taro);

        assertThat(fewFollowing).isEqualTo(2);
        assertThat(manyFollowing).isEqualTo(fewFollowing);
        assertThat(fewFollowers).isEqualTo(2);
        assertThat(manyFollowers).isEqualTo(fewFollowers);
        // 20人とも、同じ1回の SQL で「taro がフォローしているか」が入っている（偶数番目だけ true）
        List<Boolean> following =
                read(
                        call(HttpMethod.GET, "/api/users/hanako/following", taro),
                        "$.data.items[*].isFollowing");
        assertThat(following).hasSize(20);
        assertThat(following.stream().filter(Boolean::booleanValue).count()).isEqualTo(10);
    }

    @Test
    @DisplayName("プロフィール：フォローや投稿の数によらず、SQL は1回（数とフォロー中かも同じ SQL）")
    void profileUsesOneQuery() throws Exception {
        String taro = signup("taro");
        signup("hanako");
        insertFollowees(0, 5);
        insertLikedPosts(userId("hanako"), userId("taro"), 5);

        assertThat(sqlCountOf(HttpMethod.GET, "/api/users/hanako", taro)).isEqualTo(1);
    }

    @Test
    @DisplayName("その人の投稿：5件でも20件でも、SQL は2回（人がいるか＋一覧）")
    void userPostsUseFixedQueries() throws Exception {
        String taro = signup("taro");
        signup("hanako");
        insertLikedPosts(userId("hanako"), userId("taro"), 5);

        int few = sqlCountOf(HttpMethod.GET, "/api/users/hanako/posts", taro);
        insertLikedPosts(userId("hanako"), userId("taro"), 20);
        int many = sqlCountOf(HttpMethod.GET, "/api/users/hanako/posts", taro);

        assertThat(few).isEqualTo(2);
        assertThat(many).isEqualTo(few);
    }

    @Test
    @DisplayName("「フォロー中」のタイムライン：フォローした人が何人でも、SQL は1回")
    void followingTimelineUsesOneQuery() throws Exception {
        String taro = signup("taro");
        signup("hanako");
        insertFollowees(0, 2);
        insertLikedPosts(userId("user0"), userId("taro"), 3);
        int few = sqlCountOf(HttpMethod.GET, "/api/timeline?tab=following", taro);
        insertFollowees(2, 10);
        for (int i = 2; i < 12; i += 2) {
            insertLikedPosts(userId("user" + i), userId("taro"), 3);
        }
        int many = sqlCountOf(HttpMethod.GET, "/api/timeline?tab=following", taro);

        assertThat(few).isEqualTo(1);
        assertThat(many).isEqualTo(few);
        assertThat(sqlCountOf(HttpMethod.GET, "/api/timeline/has-new?tab=following&since=0", taro))
                .isEqualTo(1);
    }

    @Test
    @DisplayName("フォロー・やめるは、1回の押しで SQL 3回（もうフォロー中でも同じ）。プロフィールを直すのは1回")
    void followAndProfileWritesUseFixedQueries() throws Exception {
        String taro = signup("taro");
        signup("hanako");
        String url = "/api/users/hanako/follow";

        assertThat(sqlCountOf(HttpMethod.POST, url, taro)).isEqualTo(3);
        assertThat(sqlCountOf(HttpMethod.POST, url, taro)).isEqualTo(3);
        assertThat(sqlCountOf(HttpMethod.DELETE, url, taro)).isEqualTo(3);
        assertThat(sqlCountOf(HttpMethod.DELETE, url, taro)).isEqualTo(3);

        sqlCounter.reset();
        call(HttpMethod.PUT, "/api/users/me", taro, "{\"displayName\":\"太郎\",\"bio\":\"\"}")
                .andExpect(status().isOk());
        assertThat(sqlCounter.count()).isEqualTo(1);
    }

    @Test
    @DisplayName("アイコンを変える・外すときは、SQL 2回（古いアイコンを読んで押さえる＋直す）。URL は計算で作る")
    void iconChangeUsesTwoQueries() throws Exception {
        String taro = signup("taro");
        Map<String, String> fields = Map.of("displayName", "太郎", "bio", "");
        MockMultipartFile icon = file("icon", TestImages.png(50, 50), "icon.png", "image/png");

        sqlCounter.reset();
        upload(HttpMethod.PUT, "/api/users/me", taro, fields, icon).andExpect(status().isOk());
        assertThat(sqlCounter.count()).isEqualTo(2);

        sqlCounter.reset();
        upload(
                        HttpMethod.PUT,
                        "/api/users/me",
                        taro,
                        Map.of("displayName", "太郎", "bio", "", "removeIcon", "true"),
                        null)
                .andExpect(status().isOk());
        assertThat(sqlCounter.count()).isEqualTo(2);

        // アイコンに触れなければ、今までどおり1回
        sqlCounter.reset();
        upload(HttpMethod.PUT, "/api/users/me", taro, fields, null).andExpect(status().isOk());
        assertThat(sqlCounter.count()).isEqualTo(1);
    }

    @Test
    @DisplayName("ユーザー検索：3人でも20人でも、SQL は1回（フォローしているかも同じ SQL で読む）")
    void searchUsesOneQuery() throws Exception {
        String taro = signup("taro");
        signup("hanako");
        insertFollowees(0, 3);

        int few = searchSqlCount(taro, "user", null);
        insertFollowees(3, 17);
        int many = searchSqlCount(taro, "user", null);

        assertThat(few).isEqualTo(1);
        assertThat(many).isEqualTo(few);
        // 20人とも、同じ1回の SQL で「taro がフォローしているか」が入っている（偶数番目だけ true）
        List<Boolean> following =
                read(searchUsers(taro, "user", null), "$.data.items[*].isFollowing");
        assertThat(following).hasSize(20);
        assertThat(following.stream().filter(Boolean::booleanValue).count()).isEqualTo(10);
    }

    @Test
    @DisplayName("ユーザー検索：空の言葉・制御文字・1000件より先は、SQL を使わない")
    void searchSkipsQueryWhenNothingCanMatch() throws Exception {
        String taro = signup("taro");

        assertThat(searchSqlCount(taro, " @ ", null)).isZero();
        assertThat(searchSqlCount(taro, "ta\u0000ro", null)).isZero();
        assertThat(searchSqlCount(taro, "taro", "1001")).isZero();
    }

    private int searchSqlCount(String token, String q, String offset) throws Exception {
        sqlCounter.reset();
        searchUsers(token, q, offset).andExpect(status().isOk());
        return sqlCounter.count();
    }
}
