package com.raisetimeline.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.startsWith;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.raisetimeline.auth.JwtService;
import com.raisetimeline.config.AuthProperties;
import com.raisetimeline.user.User;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Map;
import javax.crypto.SecretKey;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;

/** 登録とログインを、本物の PostgreSQL・Spring Security・JWT を通して確かめる（機能定義書 01 の8章）。 */
class AuthIntegrationTest extends DatabaseIntegrationTest {

    private static final String SIGNUP =
            "{\"email\":\"%s\",\"password\":\"%s\",\"handle\":\"%s\",\"displayName\":\"太郎\"}";

    private static final String LOGIN = "{\"email\":\"%s\",\"password\":\"%s\"}";

    @Autowired private SecretKey jwtSecretKey;

    @Autowired private AuthProperties authProperties;

    private ResultActions signup(String email, String password, String handle) throws Exception {
        return mockMvc.perform(
                post("/api/auth/signup")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(SIGNUP.formatted(email, password, handle)));
    }

    private ResultActions login(String email, String password) throws Exception {
        return mockMvc.perform(
                post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(LOGIN.formatted(email, password)));
    }

    private ResultActions me(String token) throws Exception {
        return mockMvc.perform(
                get("/api/auth/me").header(HttpHeaders.AUTHORIZATION, "Bearer " + token));
    }

    private static String token(ResultActions result) throws Exception {
        return JsonPath.read(
                result.andReturn().getResponse().getContentAsString(), "$.data.accessToken");
    }

    @Test
    @DisplayName("AC-101・AC-106：登録すると 201 と JWT が返り、DB には BCrypt の値だけが入る")
    void signupCreatesUserAndToken() throws Exception {
        ResultActions result =
                signup("Taro@Example.com", "password1", "taro")
                        .andExpect(status().isCreated())
                        .andExpect(jsonPath("$.success").value(true))
                        .andExpect(jsonPath("$.data.user.handle").value("taro"))
                        .andExpect(jsonPath("$.data.user.displayName").value("太郎"))
                        .andExpect(jsonPath("$.data.user.email").doesNotExist())
                        .andExpect(jsonPath("$.data.user.passwordHash").doesNotExist())
                        .andExpect(jsonPath("$.data.expiresAt").isNotEmpty())
                        // リフレッシュトークンは本文に入れず、Cookie でだけ渡す
                        .andExpect(jsonPath("$.data.refreshToken").doesNotExist())
                        .andExpect(
                                header().string(HttpHeaders.SET_COOKIE, startsWith("rt_refresh=")));

        me(token(result))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.handle").value("taro"));

        Map<String, Object> row = jdbc.queryForMap("SELECT email, password_hash FROM users");
        assertThat(row.get("email")).isEqualTo("taro@example.com");
        assertThat((String) row.get("password_hash")).startsWith("$2").doesNotContain("password1");
    }

    @Test
    @DisplayName("AC-102・AC-104：大文字を変えただけの同じメールアドレスは 409 で断る")
    void duplicateEmailIsConflict() throws Exception {
        signup("taro@example.com", "password1", "taro").andExpect(status().isCreated());

        signup("TARO@example.com", "password1", "jiro")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.error.code").value("ALREADY_TAKEN"))
                .andExpect(jsonPath("$.error.fields.email").value("このメールアドレスはすでに使われています"));
        assertThat(jdbc.queryForObject("SELECT count(*) FROM users", Integer.class)).isOne();
    }

    @Test
    @DisplayName("後ろに NBSP の付いたメールアドレスは取り除いて登録し、見た目が同じアドレスは 409 で断る")
    void nbspEmailIsSameAddress() throws Exception {
        signup("taro@example.com\\u00a0", "password1", "taro")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.user.handle").value("taro"));
        assertThat(jdbc.queryForObject("SELECT email FROM users", String.class))
                .isEqualTo("taro@example.com");

        signup("taro@example.com", "password1", "jiro")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.fields.email").value("このメールアドレスはすでに使われています"));
        signup("\\u3000taro@example.com", "password1", "saburo").andExpect(status().isConflict());
        login("taro@example.com", "password1").andExpect(status().isOk());
        login("taro@example.com\\u00a0", "password1").andExpect(status().isOk());
        assertThat(jdbc.queryForObject("SELECT count(*) FROM users", Integer.class)).isOne();
    }

    @Test
    @DisplayName("途中にゼロ幅の空白が入ったメールアドレスは 400 で断る")
    void zeroWidthEmailIsBadRequest() throws Exception {
        signup("ta\\u200bro@example.com", "password1", "taro")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.email").value("メールアドレスの形が正しくありません"));
        assertThat(jdbc.queryForObject("SELECT count(*) FROM users", Integer.class)).isZero();
    }

    @Test
    @DisplayName("AC-103：同じユーザーIDは 409 で断る")
    void duplicateHandleIsConflict() throws Exception {
        signup("taro@example.com", "password1", "taro").andExpect(status().isCreated());

        signup("jiro@example.com", "password1", "taro")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.fields.handle").value("このユーザーIDはすでに使われています"));
    }

    @Test
    @DisplayName("AC-105：7字のパスワードは 400 で、項目ごとの理由を返す")
    void shortPasswordIsBadRequest() throws Exception {
        signup("taro@example.com", "abcdef1", "taro")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("VALIDATION_ERROR"))
                .andExpect(jsonPath("$.error.fields.password").value("パスワードは8〜64文字にしてください"));
    }

    @Test
    @DisplayName("AC-107：正しいメールアドレスとパスワードでログインでき、その JWT で本人を読める")
    void loginSucceeds() throws Exception {
        signup("taro@example.com", "password1", "taro");

        ResultActions result =
                login(" Taro@Example.com ", "password1")
                        .andExpect(status().isOk())
                        .andExpect(jsonPath("$.data.user.handle").value("taro"))
                        .andExpect(
                                header().string(HttpHeaders.SET_COOKIE, startsWith("rt_refresh=")));

        me(token(result)).andExpect(status().isOk());
    }

    @Test
    @DisplayName("AC-108：パスワードが違っても、メールアドレスがなくても、同じ 401 の文を返す")
    void wrongCredentialsAreUnauthorized() throws Exception {
        signup("taro@example.com", "password1", "taro");

        for (ResultActions result :
                new ResultActions[] {
                    login("taro@example.com", "password2"), login("nobody@example.com", "password1")
                }) {
            result.andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.error.message").value("メールアドレスかパスワードが違います"));
        }
    }

    @Test
    @DisplayName("AC-112：5回続けて失敗すると、6回目は正しいパスワードでも 429 になる")
    void fiveFailuresLockLogin() throws Exception {
        signup("taro@example.com", "password1", "taro");

        for (int i = 0; i < 5; i++) {
            login("taro@example.com", "wrong" + i).andExpect(status().isUnauthorized());
        }

        login("taro@example.com", "password1")
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.error.code").value("TOO_MANY_FAILURES"));
        // 失敗の回数は、401 を返しても取り消されずに残っている
        Map<String, Object> row =
                jdbc.queryForMap("SELECT failed_login_count, locked_until FROM users");
        assertThat(row.get("failed_login_count")).isEqualTo(5);
        assertThat(row.get("locked_until")).isNotNull();
    }

    @Test
    @DisplayName("止める時刻を過ぎたら、1回目から数え直し、成功すると0に戻る")
    void expiredLockStartsOver() throws Exception {
        signup("taro@example.com", "password1", "taro");
        jdbc.update(
                "UPDATE users SET failed_login_count = 5,"
                        + " locked_until = now() - interval '1 second'");

        login("taro@example.com", "wrong").andExpect(status().isUnauthorized());
        assertThat(
                        jdbc.queryForObject(
                                "SELECT failed_login_count || ':' || (locked_until IS NULL)"
                                        + " FROM users",
                                String.class))
                .isEqualTo("1:true");

        login("taro@example.com", "password1").andExpect(status().isOk());
        assertThat(jdbc.queryForObject("SELECT failed_login_count FROM users", Integer.class))
                .isZero();
    }

    @Test
    @DisplayName("JWT がなければ 401、壊れていれば期限切れの文で 401 を返す")
    void missingOrBrokenTokenIsUnauthorized() throws Exception {
        mockMvc.perform(get("/api/auth/me"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("UNAUTHORIZED"))
                .andExpect(header().string(HttpHeaders.WWW_AUTHENTICATE, startsWith("Bearer")));

        me("not-a-jwt")
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("TOKEN_INVALID"))
                .andExpect(jsonPath("$.error.message").value("ログインの期限が切れました。もう一度ログインしてください"));
    }

    @Test
    @DisplayName("15分を過ぎた JWT は、期限切れとして 401 を返す")
    void expiredTokenIsUnauthorized() throws Exception {
        signup("taro@example.com", "password1", "taro");
        Long id = jdbc.queryForObject("SELECT id FROM users", Long.class);
        assertThat(id).isNotNull();
        Clock sixteenMinutesAgo = Clock.fixed(Instant.now().minusSeconds(960), ZoneOffset.UTC);
        String old =
                new JwtService(
                                com.raisetimeline.config.JwtConfig.encoder(jwtSecretKey),
                                sixteenMinutesAgo,
                                authProperties)
                        .issue(new User(id, "taro", "太郎", "", "", "", null, 0, null, Instant.now()))
                        .value();

        me(old).andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("TOKEN_INVALID"));
    }

    @Test
    @DisplayName("JWT は正しくても、その人がもういなければ 401 を返す")
    void tokenOfMissingUserIsUnauthorized() throws Exception {
        String token = token(signup("taro@example.com", "password1", "taro"));
        jdbc.update("DELETE FROM users");

        me(token).andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName("M1：期限切れや壊れた JWT が付いたままでも、ログインと新規登録はできる")
    void staleTokenDoesNotBlockLoginOrSignup() throws Exception {
        signup("taro@example.com", "password1", "taro");

        mockMvc.perform(
                        post("/api/auth/login")
                                .header(HttpHeaders.AUTHORIZATION, "Bearer not-a-jwt")
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(LOGIN.formatted("taro@example.com", "password1")))
                .andExpect(status().isOk());
        mockMvc.perform(
                        post("/api/auth/signup")
                                .header(HttpHeaders.AUTHORIZATION, "Bearer not-a-jwt")
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(SIGNUP.formatted("jiro@example.com", "password1", "jiro")))
                .andExpect(status().isCreated());
        // ほかの API では、今までどおり JWT を確かめる
        me("not-a-jwt").andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName("M2：NUL の入ったメールアドレスは、登録でもログインでも 500 ではなく 400 になる")
    void nulCharactersAreBadRequest() throws Exception {
        signup("taro\\u0000@example.com", "password1", "taro")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.email").value("メールアドレスに使えない文字が入っています"));
        login("taro\\u0000@example.com", "password1")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.email").value("メールアドレスに使えない文字が入っています"));
    }

    @Test
    @DisplayName("見えない文字だけの表示名は 400 で断る")
    void invisibleDisplayNameIsBadRequest() throws Exception {
        mockMvc.perform(
                        post("/api/auth/signup")
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        "{\"email\":\"taro@example.com\",\"password\":\"password1\","
                                                + "\"handle\":\"taro\","
                                                + "\"displayName\":\"\\u00a0\\u200b\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.displayName").value("表示名を入れてください"));
        assertThat(jdbc.queryForObject("SELECT count(*) FROM users", Integer.class)).isZero();
    }

    @Test
    @DisplayName("ログインしていても、ない URL は 404 を共通の包みで返す")
    void unknownUrlIsNotFound() throws Exception {
        String token = token(signup("taro@example.com", "password1", "taro"));

        mockMvc.perform(get("/api/nothing").header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.code").value("NOT_FOUND"));
    }
}
