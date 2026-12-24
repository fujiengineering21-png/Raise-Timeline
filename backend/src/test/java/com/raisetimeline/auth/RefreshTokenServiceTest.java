package com.raisetimeline.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.raisetimeline.common.ApiException;
import com.raisetimeline.config.AuthProperties;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.http.HttpStatus;

/** リフレッシュトークンの決まり（7日・ローテーション・30秒・家族ごと止める）を、データベースなしで確かめる。 */
class RefreshTokenServiceTest {

    private static final Instant NOW = Instant.parse("2026-12-24T00:00:00Z");

    private static final UUID FAMILY = UUID.fromString("00000000-0000-0000-0000-000000000001");

    private static final String RAW = "old-token";

    private RefreshTokenMapper mapper;

    private RefreshTokenService service;

    @BeforeEach
    void setUp() {
        mapper = mock(RefreshTokenMapper.class);
        var properties = new AuthProperties(Duration.ofMinutes(15), Duration.ofDays(7), true);
        service = new RefreshTokenService(mapper, Clock.fixed(NOW, ZoneOffset.UTC), properties);
    }

    private void stored(Instant expiresAt, Instant usedAt, Instant revokedAt) {
        when(mapper.findByHash(RefreshTokenService.hash(RAW)))
                .thenReturn(
                        Optional.of(
                                new RefreshToken(3L, 7L, FAMILY, expiresAt, usedAt, revokedAt)));
    }

    @Test
    @DisplayName("新しい券は、32バイトの乱数で、DB には SHA-256 だけを7日の期限で入れる")
    void issueStoresOnlyHash() {
        IssuedRefreshToken token = service.issue(7L);

        ArgumentCaptor<String> hash = ArgumentCaptor.forClass(String.class);
        verify(mapper)
                .insert(eq(7L), any(UUID.class), hash.capture(), eq(NOW.plus(Duration.ofDays(7))));
        assertThat(token.value()).hasSize(43).doesNotContain("=");
        assertThat(hash.getValue())
                .hasSize(64)
                .isEqualTo(RefreshTokenService.hash(token.value()))
                .isNotEqualTo(token.value());
        assertThat(token.expiresAt()).isEqualTo(NOW.plus(Duration.ofDays(7)));
        assertThat(token.toString()).doesNotContain(token.value());
        // 出すたびに違う券になる
        assertThat(service.issue(7L).value()).isNotEqualTo(token.value());
    }

    @Test
    @DisplayName("替えると、古い券を使用済みにして、同じ家族の新しい券を、今から7日で出す")
    void rotateMarksUsedAndIssuesInSameFamily() {
        stored(NOW.plusSeconds(1), null, null);
        when(mapper.markUsed(3L, NOW)).thenReturn(1);

        RefreshTokenService.Rotation rotation = service.rotate(RAW);

        assertThat(rotation.userId()).isEqualTo(7L);
        assertThat(rotation.token().expiresAt()).isEqualTo(NOW.plus(Duration.ofDays(7)));
        verify(mapper)
                .insert(
                        7L,
                        FAMILY,
                        RefreshTokenService.hash(rotation.token().value()),
                        NOW.plus(Duration.ofDays(7)));
    }

    @Test
    @DisplayName("券がない・空・長すぎる・知らない券は、DB を変えずに 401")
    void missingOrUnknownTokenIsRejected() {
        for (String raw : new String[] {null, "", "  ", "x".repeat(129), "unknown"}) {
            assertThatThrownBy(() -> service.rotate(raw))
                    .isInstanceOfSatisfying(
                            RefreshRejectedException.class,
                            ex -> {
                                assertThat(ex.status()).isEqualTo(HttpStatus.UNAUTHORIZED);
                                assertThat(ex.error().code()).isEqualTo("REFRESH_INVALID");
                            });
        }
        verify(mapper, never()).markUsed(anyLong(), any());
        verify(mapper, never()).insert(anyLong(), any(), anyString(), any());
    }

    @Test
    @DisplayName("期限ちょうどの券と、止めた券は 401")
    void expiredOrRevokedTokenIsRejected() {
        stored(NOW, null, null);
        assertThatThrownBy(() -> service.rotate(RAW)).isInstanceOf(RefreshRejectedException.class);

        stored(NOW.plusSeconds(60), null, NOW.minusSeconds(1));
        assertThatThrownBy(() -> service.rotate(RAW)).isInstanceOf(RefreshRejectedException.class);

        verify(mapper, never()).markUsed(anyLong(), any());
        verify(mapper, never()).revokeFamily(any(), any());
    }

    @Test
    @DisplayName("使用済みになって30秒ちょうどまでは、家族を止めずに 409")
    void reuseWithinGraceIsRaced() {
        stored(NOW.plusSeconds(60), NOW.minusSeconds(30), null);

        assertThatThrownBy(() -> service.rotate(RAW))
                .isInstanceOfSatisfying(
                        ApiException.class,
                        ex -> {
                            assertThat(ex).isNotInstanceOf(RefreshRejectedException.class);
                            assertThat(ex.status()).isEqualTo(HttpStatus.CONFLICT);
                            assertThat(ex.error().code()).isEqualTo("REFRESH_RACED");
                        });
        verify(mapper, never()).revokeFamily(any(), any());
    }

    @Test
    @DisplayName("使用済みになって30秒を過ぎた券がまた来たら、盗まれたとみなして家族を全部止める")
    void reuseAfterGraceRevokesFamily() {
        stored(NOW.plusSeconds(60), NOW.minusSeconds(31), null);

        assertThatThrownBy(() -> service.rotate(RAW)).isInstanceOf(RefreshRejectedException.class);

        verify(mapper).revokeFamily(FAMILY, NOW);
        verify(mapper, never()).insert(anyLong(), any(), anyString(), any());
    }

    @Test
    @DisplayName("読んだあとに、ほかの依頼が先に使用済みにしたら 409 で、新しい券は出さない")
    void lostRaceIsConflict() {
        stored(NOW.plusSeconds(60), null, null);
        when(mapper.markUsed(3L, NOW)).thenReturn(0);

        assertThatThrownBy(() -> service.rotate(RAW))
                .isInstanceOfSatisfying(
                        ApiException.class,
                        ex -> assertThat(ex.status()).isEqualTo(HttpStatus.CONFLICT));
        verify(mapper, never()).insert(anyLong(), any(), anyString(), any());
    }

    @Test
    @DisplayName("ログアウトは、券の家族を止める。券がない・知らない券なら何もしない")
    void revokeStopsFamilyOrDoesNothing() {
        stored(NOW.plusSeconds(60), null, null);
        service.revoke(RAW);
        verify(mapper).revokeFamily(FAMILY, NOW);

        RefreshTokenMapper empty = mock(RefreshTokenMapper.class);
        var properties = new AuthProperties(Duration.ofMinutes(15), Duration.ofDays(7), true);
        var other = new RefreshTokenService(empty, Clock.fixed(NOW, ZoneOffset.UTC), properties);
        other.revoke(null);
        verifyNoInteractions(empty);
        other.revoke("unknown");
        verify(empty, never()).revokeFamily(any(), any());
    }
}
