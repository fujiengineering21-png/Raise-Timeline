package com.raisetimeline.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;

/**
 * API 仕様書（Swagger UI）を開いたとき（手元の Mac で bootRun したとき）を確かめる。
 * bootRun は起動の引数 --springdoc.api-docs.enabled=true を渡す（build.gradle）。ここでも同じ引数で起動する。
 */
@SpringBootTest(args = "--springdoc.api-docs.enabled=true")
class ApiDocsOpenIntegrationTest extends ApiIntegrationTest {

    private ResultActions apiDocs() throws Exception {
        return mockMvc.perform(get("/v3/api-docs"));
    }

    @Test
    @DisplayName("ログインなしで、仕様書の JSON（OpenAPI 3）を読める。主な API の住所がある")
    void servesApiDocsWithoutLogin() throws Exception {
        ResultActions result =
                apiDocs()
                        .andExpect(status().isOk())
                        .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON));

        String version = read(result, "$.openapi");
        assertThat(version).startsWith("3.");
        Map<String, Object> paths = read(result, "$.paths");
        assertThat(paths)
                .containsKeys(
                        "/api/auth/signup",
                        "/api/auth/login",
                        "/api/timeline",
                        "/api/posts",
                        "/api/posts/{id}",
                        "/api/users/me",
                        "/api/search/users");
    }

    @Test
    @DisplayName("ログインした本人（@AuthenticationPrincipal Jwt）は、仕様書の入力欄に出ない")
    void hidesAuthenticatedPrincipal() throws Exception {
        ResultActions result = apiDocs().andExpect(status().isOk());

        List<String> names = read(result, "$.paths..parameters[*].name");
        assertThat(names).isNotEmpty().doesNotContain("jwt");
        Map<String, Object> schemas = read(result, "$.components.schemas");
        assertThat(schemas).doesNotContainKey("Jwt");
    }

    @Test
    @DisplayName("ログインなしで、Swagger UI の画面と、その設定を読める")
    void servesSwaggerUiWithoutLogin() throws Exception {
        mockMvc.perform(get("/swagger-ui/index.html"))
                .andExpect(status().isOk())
                .andExpect(content().contentTypeCompatibleWith(MediaType.TEXT_HTML));
        mockMvc.perform(get("/v3/api-docs/swagger-config"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.url").value("/v3/api-docs"));
    }

    @Test
    @DisplayName("短い住所 /swagger-ui.html は、Swagger UI の画面へ移る")
    void redirectsShortUrlToSwaggerUi() throws Exception {
        mockMvc.perform(get("/swagger-ui.html")).andExpect(status().is3xxRedirection());
    }

    @ParameterizedTest(name = "{0} {1}")
    @CsvSource({
        "POST, /v3/api-docs",
        "PUT, /v3/api-docs",
        "PATCH, /v3/api-docs",
        "DELETE, /v3/api-docs",
        "POST, /v3/api-docs/swagger-config",
        "POST, /swagger-ui/index.html",
        "DELETE, /swagger-ui/index.html",
        "POST, /swagger-ui.html"
    })
    @DisplayName("ログインなしで通すのは見る操作（GET）だけ。ほかの操作は、仕様書の住所でも 401")
    void onlyGetIsOpenWithoutLogin(String method, String url) throws Exception {
        // 通していたら、仕様書の部品まで届いて 405（その操作はない）になる。401 なら、手前で止まっている
        mockMvc.perform(request(HttpMethod.valueOf(method), url))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("UNAUTHORIZED"));
    }

    @Test
    @DisplayName("仕様書を開いていても、ログインが要る API はログインなしで 401 のまま")
    void otherApisStillNeedLogin() throws Exception {
        mockMvc.perform(get("/api/timeline").param("tab", "all"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("UNAUTHORIZED"));
        mockMvc.perform(get("/api/auth/me")).andExpect(status().isUnauthorized());
    }
}
