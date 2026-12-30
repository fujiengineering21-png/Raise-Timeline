package com.raisetimeline.integration;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

/**
 * 本物の PostgreSQL を使う結合テストの土台（TaskBoard と同じ作り）。
 * 先に {@code docker compose up -d} でデータベースを起動しておく。サーバーのポートは開かない（MockMvc で呼ぶ）。
 * テスト専用のスキーマ raise_timeline_test を使い、テストのたびに中身を空にする。
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("integration")
abstract class DatabaseIntegrationTest {

    static final String TEST_SCHEMA = "raise_timeline_test";

    @Autowired protected MockMvc mockMvc;

    @Autowired protected JdbcTemplate jdbc;

    @BeforeEach
    void resetTestSchema() {
        // 中身を消す前に、開発用のスキーマにつながっていないことを必ず確かめる
        assertThat(jdbc.queryForObject("SELECT current_schema()", String.class))
                .isEqualTo(TEST_SCHEMA);
        // 設定を間違えても開発用の表が消えないように、スキーマ名まで書く
        jdbc.execute(
                "TRUNCATE raise_timeline_test.follows, raise_timeline_test.likes,"
                        + " raise_timeline_test.comments,"
                        + " raise_timeline_test.posts, raise_timeline_test.refresh_tokens,"
                        + " raise_timeline_test.users"
                        + " RESTART IDENTITY");
    }
}
