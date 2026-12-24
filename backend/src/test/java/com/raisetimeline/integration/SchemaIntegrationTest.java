package com.raisetimeline.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;

/** Flyway が users を DB設計 3.1 どおりに作ったかを確かめる。 */
class SchemaIntegrationTest extends DatabaseIntegrationTest {

    private static final String INSERT =
            "INSERT INTO raise_timeline_test.users (handle, display_name, email, password_hash)"
                    + " VALUES (?, '太郎', ?, 'x')";

    @Test
    @DisplayName("新しいユーザーは自己紹介が空で失敗の回数が0になる")
    void newUserHasEmptyBioAndZeroFailures() {
        jdbc.update(INSERT, "taro", "taro@example.com");
        assertThat(
                        jdbc.queryForObject(
                                "SELECT bio || ':' || failed_login_count FROM users", String.class))
                .isEqualTo(":0");
    }

    @Test
    @DisplayName("同じメールアドレスは入らない")
    void duplicateEmailIsRejected() {
        jdbc.update(INSERT, "taro", "taro@example.com");
        assertThatThrownBy(() -> jdbc.update(INSERT, "jiro", "taro@example.com"))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("uq_users_email");
    }

    @Test
    @DisplayName("同じユーザーIDは入らない")
    void duplicateHandleIsRejected() {
        jdbc.update(INSERT, "taro", "taro@example.com");
        assertThatThrownBy(() -> jdbc.update(INSERT, "taro", "jiro@example.com"))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("uq_users_handle");
    }

    @Test
    @DisplayName("決まりに合わないユーザーIDは入らない")
    void invalidHandleIsRejected() {
        assertThatThrownBy(() -> jdbc.update(INSERT, "Taro", "taro@example.com"))
                .isInstanceOf(DataIntegrityViolationException.class);
    }
}
