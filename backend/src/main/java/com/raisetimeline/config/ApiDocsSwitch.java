package com.raisetimeline.config;

import java.util.Map;
import org.springframework.boot.EnvironmentPostProcessor;
import org.springframework.boot.SpringApplication;
import org.springframework.core.Ordered;
import org.springframework.core.env.CommandLinePropertySource;
import org.springframework.core.env.ConfigurableEnvironment;
import org.springframework.core.env.MapPropertySource;
import org.springframework.core.env.PropertySource;

/**
 * API 仕様書（Swagger UI）を開くかを、起動の引数の1つの値だけで決める（初めの値は閉じる）。
 *
 * <ul>
 *   <li>見るのは、起動の引数 {@code --springdoc.api-docs.enabled=true} だけ。
 *       手元の Mac で {@code ./gradlew bootRun} したときに、build.gradle が渡す
 *   <li>.env・環境変数・システムプロパティ・設定ファイルの値は見ない。
 *       公開のとき（java -jar で、この引数なし）に、ほかの所に何が書いてあっても開かないようにするため
 *   <li>決めた値を、仕様書の JSON（springdoc.api-docs.enabled）と画面（springdoc.swagger-ui.enabled）の
 *       両方に、いちばん強い所へ書く。ログインなしで通すか（{@link SecurityConfig}）も、同じ値を読む
 *   <li>値が true・false 以外なら、起動を止める。springdoc は「false 以外なら開く」と読み、
 *       Spring は 0・off・no を「閉じる」と読むので、そのままだと仕様書だけ開いてしまう
 * </ul>
 *
 * <p>設定ファイルと .env を読み込んだあとに動かす（{@link #getOrder()}）。登録は META-INF/spring.factories。
 */
public class ApiDocsSwitch implements EnvironmentPostProcessor, Ordered {

    /** 仕様書の JSON を出すか。起動の引数の名前も、これと同じ。 */
    static final String API_DOCS_ENABLED = "springdoc.api-docs.enabled";

    /** Swagger UI の画面を出すか。起動の引数では決めず、JSON と同じ値にそろえる。 */
    static final String SWAGGER_UI_ENABLED = "springdoc.swagger-ui.enabled";

    private static final String SOURCE_NAME = "raiseTimelineApiDocsSwitch";

    @Override
    public void postProcessEnvironment(
            ConfigurableEnvironment environment, SpringApplication application) {
        String enabled = Boolean.toString(openedByStartupArgument(environment));
        environment
                .getPropertySources()
                .addFirst(
                        new MapPropertySource(
                                SOURCE_NAME,
                                Map.of(API_DOCS_ENABLED, enabled, SWAGGER_UI_ENABLED, enabled)));
    }

    private static boolean openedByStartupArgument(ConfigurableEnvironment environment) {
        PropertySource<?> args =
                environment
                        .getPropertySources()
                        .get(CommandLinePropertySource.COMMAND_LINE_PROPERTY_SOURCE_NAME);
        Object value = args == null ? null : args.getProperty(API_DOCS_ENABLED);
        if (value == null) {
            return false;
        }
        return switch (value.toString()) {
            case "true" -> true;
            case "false" -> false;
            default ->
                    throw new IllegalStateException(
                            "起動の引数 --" + API_DOCS_ENABLED + " は true か false だけにしてください");
        };
    }

    /** 設定ファイルと .env を読む部品（ConfigDataEnvironmentPostProcessor）より、あとに動かす。 */
    @Override
    public int getOrder() {
        return Ordered.LOWEST_PRECEDENCE;
    }
}
