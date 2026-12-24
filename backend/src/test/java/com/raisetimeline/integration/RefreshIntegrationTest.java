package com.raisetimeline.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import jakarta.servlet.http.Cookie;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.ResultActions;

/** リフレッシュトークンの出し直しとログアウトを、本物の PostgreSQL を通して確かめる（機能定義書 01 の R-105・R-106）。 */
class RefreshIntegrationTest extends DatabaseIntegrationTest {

    private static final String COOKIE = "rt_refresh";

    private MockHttpServletResponse signupTaro() throws Exception {
        return mockMvc.perform(
                        post("/api/auth/signup")
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        "{\"email\":\"taro@example.com\",\"password\":\"password1\","
                                                + "\"handle\":\"taro\",\"displayName\":\"太郎\"}"))
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse();
    }

    private ResultActions refresh(String refreshToken) throws Exception {
        return mockMvc.perform(post("/api/auth/refresh").cookie(new Cookie(COOKIE, refreshToken)));
    }

    private static String setCookie(MockHttpServletResponse response) {
        String header = response.getHeader(HttpHeaders.SET_COOKIE);
        assertThat(header).isNotNull();
        return header;
    }

    /** Set-Cookie の見出しから、券そのものを取り出す。 */
    private static String cookieValue(MockHttpServletResponse response) {
        String header = setCookie(response);
        return header.substring(COOKIE.length() + 1, header.indexOf(';'));
    }

    private static String accessToken(MockHttpServletResponse response) throws Exception {
        return JsonPath.read(response.getContentAsString(), "$.data.accessToken");
    }

    @Test
    @DisplayName(
            "ログインの Cookie は HttpOnly・SameSite=Strict・Path=/api/auth・7日・Secure で、DB には SHA-256 だけが入る")
    void cookieHasSafeAttributes() throws Exception {
        MockHttpServletResponse response = signupTaro();

        String header = setCookie(response);
        assertThat(header)
                .startsWith(COOKIE + "=")
                .contains("Path=/api/auth")
                .contains("Max-Age=" + Duration.ofDays(7).toSeconds())
                .contains("HttpOnly")
                .contains("Secure")
                .contains("SameSite=Strict");
        String raw = cookieValue(response);
        assertThat(raw).hasSize(43);
        String stored = jdbc.queryForObject("SELECT token_hash FROM refresh_tokens", String.class);
        assertThat(stored).hasSize(64).isNotEqualTo(raw);
    }

    @Test
    @DisplayName("AC-109：出し直すと新しい JWT と新しい券が出て、期限は今から7日に数え直す")
    void refreshRotatesToken() throws Exception {
        String first = cookieValue(signupTaro());

        MockHttpServletResponse response =
                refresh(first)
                        .andExpect(status().isOk())
                        .andExpect(jsonPath("$.data.user.handle").value("taro"))
                        .andExpect(jsonPath("$.data.expiresAt").isNotEmpty())
                        .andReturn()
                        .getResponse();
        String second = cookieValue(response);
        assertThat(second).isNotEqualTo(first);

        mockMvc.perform(
                        get("/api/auth/me")
                                .header(
                                        HttpHeaders.AUTHORIZATION,
                                        "Bearer " + accessToken(response)))
                .andExpect(status().isOk());

        List<Map<String, Object>> rows =
                jdbc.queryForList(
                        "SELECT family_id, used_at, expires_at FROM refresh_tokens ORDER BY id");
        assertThat(rows).hasSize(2);
        assertThat(rows.get(0).get("family_id")).isEqualTo(rows.get(1).get("family_id"));
        assertThat(rows.get(0).get("used_at")).isNotNull();
        assertThat(rows.get(1).get("used_at")).isNull();
        Instant expiresAt = ((Timestamp) rows.get(1).get("expires_at")).toInstant();
        assertThat(Duration.between(Instant.now(), expiresAt))
                .isBetween(Duration.ofDays(7).minusMinutes(1), Duration.ofDays(7));
    }

    @Test
    @DisplayName("使い終わった券を30秒以内にまた使うと 409 で、Cookie は消さず、新しい券はそのまま使える")
    void reuseWithinGraceKeepsFamily() throws Exception {
        String first = cookieValue(signupTaro());
        String second = cookieValue(refresh(first).andReturn().getResponse());

        refresh(first)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("REFRESH_RACED"))
                .andExpect(header().doesNotExist(HttpHeaders.SET_COOKIE));

        refresh(second).andExpect(status().isOk());
    }

    @Test
    @DisplayName("使い終わった券を30秒より後にまた使うと、盗まれたとみなし、家族の券を全部止める")
    void reuseAfterGraceRevokesFamily() throws Exception {
        String first = cookieValue(signupTaro());
        String second = cookieValue(refresh(first).andReturn().getResponse());
        jdbc.update(
                "UPDATE refresh_tokens SET used_at = now() - interval '31 seconds'"
                        + " WHERE used_at IS NOT NULL");

        refresh(first)
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("REFRESH_INVALID"))
                .andExpect(jsonPath("$.error.message").value("ログインの期限が切れました。もう一度ログインしてください"))
                .andExpect(header().string(HttpHeaders.SET_COOKIE, containsString("Max-Age=0")));
        // 401 を返しても、止めた分は取り消されない
        refresh(second).andExpect(status().isUnauthorized());
        assertThat(
                        jdbc.queryForObject(
                                "SELECT count(*) FROM refresh_tokens WHERE revoked_at IS NULL",
                                Integer.class))
                .isZero();
    }

    @Test
    @DisplayName("期限を過ぎた券・券なし・知らない券は 401 で、Cookie を消す")
    void expiredOrMissingTokenIsRejected() throws Exception {
        String first = cookieValue(signupTaro());
        jdbc.update("UPDATE refresh_tokens SET expires_at = now() - interval '1 second'");

        refresh(first).andExpect(status().isUnauthorized());
        mockMvc.perform(post("/api/auth/refresh"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("REFRESH_INVALID"))
                .andExpect(header().string(HttpHeaders.SET_COOKIE, containsString("Max-Age=0")));
        refresh("unknown").andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName("期限切れの JWT が付いたままでも、出し直しとログアウトはできる")
    void staleBearerDoesNotBlockRefresh() throws Exception {
        String first = cookieValue(signupTaro());

        String second =
                cookieValue(
                        mockMvc.perform(
                                        post("/api/auth/refresh")
                                                .header(
                                                        HttpHeaders.AUTHORIZATION,
                                                        "Bearer not-a-jwt")
                                                .cookie(new Cookie(COOKIE, first)))
                                .andExpect(status().isOk())
                                .andReturn()
                                .getResponse());
        mockMvc.perform(
                        post("/api/auth/logout")
                                .header(HttpHeaders.AUTHORIZATION, "Bearer not-a-jwt")
                                .cookie(new Cookie(COOKIE, second)))
                .andExpect(status().isNoContent());
    }

    @Test
    @DisplayName("AC-110：ログアウトすると 204 で Cookie を消し、その券ではもう出し直せない")
    void logoutRevokesToken() throws Exception {
        String first = cookieValue(signupTaro());

        mockMvc.perform(post("/api/auth/logout").cookie(new Cookie(COOKIE, first)))
                .andExpect(status().isNoContent())
                .andExpect(header().string(HttpHeaders.SET_COOKIE, containsString("Max-Age=0")));

        refresh(first).andExpect(status().isUnauthorized());
        // 券がなくても、何度押しても 204
        mockMvc.perform(post("/api/auth/logout")).andExpect(status().isNoContent());
        mockMvc.perform(post("/api/auth/logout").cookie(new Cookie(COOKIE, first)))
                .andExpect(status().isNoContent());
    }

    @Test
    @DisplayName("ログアウトしても、別の端末（別の家族）の券は使える")
    void logoutKeepsOtherFamilies() throws Exception {
        String phone = cookieValue(signupTaro());
        String laptop =
                cookieValue(
                        mockMvc.perform(
                                        post("/api/auth/login")
                                                .contentType(MediaType.APPLICATION_JSON)
                                                .content(
                                                        "{\"email\":\"taro@example.com\","
                                                                + "\"password\":\"password1\"}"))
                                .andExpect(status().isOk())
                                .andReturn()
                                .getResponse());

        mockMvc.perform(post("/api/auth/logout").cookie(new Cookie(COOKIE, phone)))
                .andExpect(status().isNoContent());

        refresh(laptop).andExpect(status().isOk());
    }

    @Test
    @DisplayName("その人がもういなければ、券も消えていて 401")
    void tokenOfDeletedUserIsRejected() throws Exception {
        String first = cookieValue(signupTaro());
        jdbc.update("DELETE FROM users");

        refresh(first).andExpect(status().isUnauthorized());
    }
}
