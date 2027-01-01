package com.raisetimeline.integration;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.HttpMethod;

/**
 * API 仕様書（Swagger UI）を閉じたとき（起動の引数なし。公開するときに java -jar で起動したとき）を確かめる。
 * 仕様書の住所も、ほかの API と同じくログインが要り、ログインしても仕様書は出ない。
 */
class ApiDocsClosedIntegrationTest extends ApiIntegrationTest {

    @ParameterizedTest(name = "{0}")
    @ValueSource(
            strings = {
                "/v3/api-docs",
                "/v3/api-docs/swagger-config",
                "/swagger-ui/index.html",
                "/swagger-ui.html"
            })
    @DisplayName("閉じているとき、ログインなしでは仕様書の住所が 401")
    void needsLoginWhenClosed(String url) throws Exception {
        mockMvc.perform(get(url))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("UNAUTHORIZED"));
    }

    @ParameterizedTest(name = "{0}")
    @ValueSource(strings = {"/v3/api-docs", "/swagger-ui/index.html"})
    @DisplayName("閉じているとき、ログインしても仕様書は出ない（404）")
    void notFoundEvenWithLoginWhenClosed(String url) throws Exception {
        String token = signup("docs_viewer");

        call(HttpMethod.GET, url, token)
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.code").value("NOT_FOUND"));
    }
}
