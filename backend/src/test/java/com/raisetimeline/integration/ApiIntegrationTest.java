package com.raisetimeline.integration;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** いいね・コメントの結合テストで使う手助け（登録・投稿・ログインした人としての呼び出し）。 */
abstract class ApiIntegrationTest extends DatabaseIntegrationTest {

    private static final String SIGNUP =
            "{\"email\":\"%s@example.com\",\"password\":\"password1\",\"handle\":\"%s\",\"displayName\":\"%s\"}";

    /** 登録して、アクセストークンを返す。表示名は「〇〇さん」。 */
    String signup(String handle) throws Exception {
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

    long userId(String handle) {
        Long id = jdbc.queryForObject("SELECT id FROM users WHERE handle = ?", Long.class, handle);
        return Objects.requireNonNull(id, "ユーザーが見つかりません: " + handle);
    }

    /** SQL で投稿を1件足して、ID を返す。 */
    long insertPost(long userId) {
        Long id =
                jdbc.queryForObject(
                        "INSERT INTO posts (user_id, body) VALUES (?, '投稿') RETURNING id",
                        Long.class,
                        userId);
        return Objects.requireNonNull(id);
    }

    /** SQL でコメントを count 件足す（本文は「コメント1」「コメント2」…）。 */
    void insertComments(long postId, long userId, int count) {
        jdbc.update(
                "INSERT INTO comments (post_id, user_id, body)"
                        + " SELECT ?, ?, 'コメント' || n FROM generate_series(1, ?) AS n",
                postId,
                userId,
                count);
    }

    /** ログインした人として呼ぶ。json が null なら中身を送らない。 */
    ResultActions call(HttpMethod method, String url, String token, String json) throws Exception {
        var request =
                MockMvcRequestBuilders.request(method, url)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + token);
        if (json != null) {
            request.contentType(MediaType.APPLICATION_JSON).content(json);
        }
        return mockMvc.perform(request);
    }

    ResultActions call(HttpMethod method, String url, String token) throws Exception {
        return call(method, url, token, null);
    }

    /**
     * 画像を送る形（multipart/form-data）で呼ぶ。画面と同じ形。
     * fields は文字の項目（body・removeImage など）。file が null なら、ファイルを付けない。
     */
    ResultActions upload(
            HttpMethod method,
            String url,
            String token,
            Map<String, String> fields,
            MockMultipartFile file)
            throws Exception {
        var request =
                MockMvcRequestBuilders.multipart(method, url)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + token);
        if (file != null) {
            request.file(file);
        }
        fields.forEach(request::param);
        return mockMvc.perform(request);
    }

    /** 届く画像のファイル。名前と種類は、中身と違っていてもよい（サーバーは中身で確かめる）。 */
    static MockMultipartFile file(String part, byte[] data, String filename, String contentType) {
        return new MockMultipartFile(part, filename, contentType, data);
    }

    /**
     * ユーザー検索を呼ぶ。言葉は queryParam で渡すので、空白・%・NUL などもそのまま届く。
     * q か offset が null なら、その値は送らない。
     */
    ResultActions searchUsers(String token, String q, String offset) throws Exception {
        var request =
                MockMvcRequestBuilders.get("/api/search/users")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + token);
        if (q != null) {
            request.queryParam("q", q);
        }
        if (offset != null) {
            request.queryParam("offset", offset);
        }
        return mockMvc.perform(request);
    }

    static <T> T read(ResultActions result, String path) throws Exception {
        return JsonPath.read(result.andReturn().getResponse().getContentAsString(), path);
    }

    static List<Long> longs(ResultActions result, String path) throws Exception {
        List<Number> raw = read(result, path);
        return raw.stream().map(Number::longValue).toList();
    }

    int count(String sql, Object... args) {
        Integer value = jdbc.queryForObject(sql, Integer.class, args);
        return Objects.requireNonNull(value);
    }
}
