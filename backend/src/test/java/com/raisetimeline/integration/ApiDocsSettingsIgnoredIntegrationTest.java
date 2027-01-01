package com.raisetimeline.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.env.Environment;
import org.springframework.http.HttpMethod;
import org.springframework.test.context.TestPropertySource;

/**
 * 設定に「開く」と書いても、起動の引数（bootRun が渡す）がなければ、API 仕様書は閉じたままなことを確かめる。
 *
 * <ul>
 *   <li>偽の設定（api-docs-fake-env.properties）を、本物の .env と同じ spring.config.import で読み込む
 *   <li>テストの設定（.env より強い）にも、同じ「開く」値を書く
 *   <li>公開のとき（java -jar で、起動の引数なし）に、.env に何が書いてあっても開かないことに当たる
 * </ul>
 */
@TestPropertySource(
        properties = {
            "spring.config.import=classpath:api-docs-fake-env.properties",
            "springdoc.api-docs.enabled=true",
            "springdoc.swagger-ui.enabled=true"
        })
class ApiDocsSettingsIgnoredIntegrationTest extends ApiIntegrationTest {

    @Autowired private Environment environment;

    @Test
    @DisplayName("偽の設定は読み込まれているが、仕様書の値は閉じる（false）に決まる")
    void settingsAreLoadedButIgnored() {
        assertThat(environment.getProperty("raise.test.fake-env-loaded")).isEqualTo("yes");
        assertThat(environment.getProperty("springdoc.api-docs.enabled")).isEqualTo("false");
        assertThat(environment.getProperty("springdoc.swagger-ui.enabled")).isEqualTo("false");
    }

    @Test
    @DisplayName("設定に「開く」と書いても、ログインなしでは仕様書の住所が 401")
    void needsLoginEvenIfSettingsSayOpen() throws Exception {
        mockMvc.perform(get("/v3/api-docs"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("UNAUTHORIZED"));
        mockMvc.perform(get("/swagger-ui/index.html")).andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName("設定に「開く」と書いても、ログインした人にも仕様書は出ない（404）")
    void notFoundEvenIfSettingsSayOpen() throws Exception {
        String token = signup("docs_settings");

        call(HttpMethod.GET, "/v3/api-docs", token).andExpect(status().isNotFound());
        call(HttpMethod.GET, "/swagger-ui/index.html", token).andExpect(status().isNotFound());
    }
}
