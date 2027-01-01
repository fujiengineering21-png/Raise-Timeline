package com.raisetimeline.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.context.config.ConfigDataEnvironmentPostProcessor;
import org.springframework.core.env.MapPropertySource;
import org.springframework.core.env.MutablePropertySources;
import org.springframework.core.env.SimpleCommandLinePropertySource;
import org.springframework.core.env.StandardEnvironment;
import org.springframework.core.env.SystemEnvironmentPropertySource;

/** API 仕様書を開くかを、起動の引数の1つの値だけで決めることを確かめる。 */
class ApiDocsSwitchTest {

    private static final String OPEN = "true";
    private static final String CLOSED = "false";

    private final ApiDocsSwitch apiDocsSwitch = new ApiDocsSwitch();

    /** 決めたあとの、仕様書の JSON と画面の値。ログインなしで通すか（SecurityConfig）も JSON の値を読む。 */
    private record Decided(String apiDocs, String swaggerUi) {}

    private Decided decide(StandardEnvironment environment) {
        apiDocsSwitch.postProcessEnvironment(environment, new SpringApplication());
        return new Decided(
                environment.getProperty(ApiDocsSwitch.API_DOCS_ENABLED),
                environment.getProperty(ApiDocsSwitch.SWAGGER_UI_ENABLED));
    }

    private static StandardEnvironment withArgs(String... args) {
        StandardEnvironment environment = new StandardEnvironment();
        environment.getPropertySources().addFirst(new SimpleCommandLinePropertySource(args));
        return environment;
    }

    @Test
    @DisplayName("何も指定しなければ閉じている（仕様書の JSON・画面・ログインなしの3つとも）")
    void closedByDefault() {
        assertThat(decide(new StandardEnvironment())).isEqualTo(new Decided(CLOSED, CLOSED));
    }

    @Test
    @DisplayName(".env・環境変数・システムプロパティに開く値があっても、起動の引数がなければ閉じている")
    void ignoresOtherSettings() {
        StandardEnvironment environment = new StandardEnvironment();
        MutablePropertySources sources = environment.getPropertySources();
        Map<String, Object> open =
                Map.of(
                        ApiDocsSwitch.API_DOCS_ENABLED,
                        OPEN,
                        ApiDocsSwitch.SWAGGER_UI_ENABLED,
                        OPEN);
        sources.replace(
                StandardEnvironment.SYSTEM_PROPERTIES_PROPERTY_SOURCE_NAME,
                new MapPropertySource(
                        StandardEnvironment.SYSTEM_PROPERTIES_PROPERTY_SOURCE_NAME, open));
        sources.replace(
                StandardEnvironment.SYSTEM_ENVIRONMENT_PROPERTY_SOURCE_NAME,
                new SystemEnvironmentPropertySource(
                        StandardEnvironment.SYSTEM_ENVIRONMENT_PROPERTY_SOURCE_NAME,
                        Map.of(
                                "SPRINGDOC_API_DOCS_ENABLED", OPEN,
                                "SPRINGDOC_SWAGGER_UI_ENABLED", OPEN)));
        sources.addLast(new MapPropertySource("Config resource 'file [../.env]'", open));
        // 決める前は、本当に「開く」と読めることを確かめておく
        assertThat(environment.getProperty(ApiDocsSwitch.API_DOCS_ENABLED)).isEqualTo(OPEN);

        assertThat(decide(environment)).isEqualTo(new Decided(CLOSED, CLOSED));
    }

    @ParameterizedTest(name = "--springdoc.api-docs.enabled={0}")
    @CsvSource({"true, true", "false, false"})
    @DisplayName("起動の引数の1つの値で、仕様書の JSON と画面がそろって決まる")
    void argumentDecidesBoth(String given, String expected) {
        Decided decided = decide(withArgs("--" + ApiDocsSwitch.API_DOCS_ENABLED + "=" + given));

        assertThat(decided).isEqualTo(new Decided(expected, expected));
    }

    @Test
    @DisplayName("画面の値だけを起動の引数で開いても、開かない（値は1つだけ）")
    void swaggerUiArgumentAloneDoesNotOpen() {
        Decided decided = decide(withArgs("--" + ApiDocsSwitch.SWAGGER_UI_ENABLED + "=true"));

        assertThat(decided).isEqualTo(new Decided(CLOSED, CLOSED));
    }

    @ParameterizedTest(name = "\"{0}\"")
    @ValueSource(strings = {"0", "1", "off", "on", "no", "yes", "TRUE", "False", ""})
    @DisplayName("起動の引数が true・false 以外なら、起動を止める（半分だけ開くのを防ぐ）")
    void rejectsOtherValues(String given) {
        StandardEnvironment environment =
                withArgs("--" + ApiDocsSwitch.API_DOCS_ENABLED + "=" + given);

        assertThatThrownBy(() -> decide(environment))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("true か false");
    }

    @Test
    @DisplayName("設定ファイルと .env を読み込んだあとに決める（あとから上書きされない）")
    void runsAfterConfigFilesAreLoaded() {
        assertThat(apiDocsSwitch.getOrder())
                .isGreaterThan(ConfigDataEnvironmentPostProcessor.ORDER);
    }
}
