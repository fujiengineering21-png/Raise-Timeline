package com.raisetimeline.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** JWT の鍵が、短いときと見本のままのときに、起動を止めることを確かめる。 */
class JwtConfigTest {

    @Test
    @DisplayName("32文字以上の鍵なら、HS256 の鍵にする")
    void acceptsLongSecret() {
        assertThat(JwtConfig.secretKey("a".repeat(32)).getAlgorithm()).isEqualTo("HmacSHA256");
    }

    @Test
    @DisplayName("31文字の鍵は受け付けない")
    void rejectsShortSecret() {
        assertThatThrownBy(() -> JwtConfig.secretKey("a".repeat(31)))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("32文字以上");
    }

    @Test
    @DisplayName("見本のままの鍵と、空の鍵は受け付けない")
    void rejectsSampleOrMissingSecret() {
        assertThatThrownBy(() -> JwtConfig.secretKey("change_me_to_random_64_hex_characters"))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("見本のまま");
        assertThatThrownBy(() -> JwtConfig.secretKey(null))
                .isInstanceOf(IllegalStateException.class);
    }
}
