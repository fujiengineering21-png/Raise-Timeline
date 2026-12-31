package com.raisetimeline.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.raisetimeline.common.ApiException;
import com.raisetimeline.config.AuthProperties;
import com.raisetimeline.config.JwtConfig;
import com.raisetimeline.image.FakeImageStorage;
import com.raisetimeline.user.NewUser;
import com.raisetimeline.user.User;
import com.raisetimeline.user.UserMapper;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;

/** 登録とログインの決まり（機能定義書 01 の R-103・R-109・R-110）を、データベースなしで確かめる。 */
class AuthServiceTest {

    private static final String SECRET = "test-secret-0123456789-abcdefghijklmnopqrstuvwxyz";

    private static final Instant NOW = Instant.parse("2026-12-24T00:00:00Z");

    private static final IssuedRefreshToken REFRESH =
            new IssuedRefreshToken("refresh-1", NOW.plus(Duration.ofDays(7)));

    private final PasswordEncoder encoder = new BCryptPasswordEncoder(4);

    private final Clock clock = Clock.fixed(NOW, ZoneOffset.UTC);

    private UserMapper mapper;

    private RefreshTokenService refreshTokens;

    private AuthService service;

    private JwtDecoder decoder;

    @BeforeEach
    void setUp() {
        mapper = mock(UserMapper.class);
        var key = JwtConfig.secretKey(SECRET);
        var properties = new AuthProperties(Duration.ofMinutes(15), Duration.ofDays(7), true);
        var jwtService = new JwtService(JwtConfig.encoder(key), clock, properties);
        refreshTokens = mock(RefreshTokenService.class);
        when(refreshTokens.issue(anyLong())).thenReturn(REFRESH);
        // 期限の確認も、テストの時刻（NOW）で行う
        decoder = JwtConfig.decoder(key, clock);
        service =
                new AuthService(
                        mapper,
                        encoder,
                        jwtService,
                        refreshTokens,
                        clock,
                        iconKey -> iconKey == null ? null : FakeImageStorage.urlOf(iconKey));
    }

    private User user(String rawPassword, int failures, Instant lockedUntil) {
        return new User(
                7L,
                "taro",
                "太郎",
                "taro@example.com",
                encoder.encode(rawPassword),
                "",
                null,
                failures,
                lockedUntil,
                NOW.minus(Duration.ofDays(1)));
    }

    @Test
    @DisplayName("登録すると、BCrypt で変えたパスワードを保存し、15分の JWT とリフレッシュトークンを返す")
    void signupStoresHashAndIssuesToken() {
        when(mapper.insert(any())).thenReturn(user("password1", 0, null));

        AuthSession session =
                service.signup(new SignupRequest("taro@example.com", "password1", "taro", "太郎"));
        AuthResponse response = session.response();

        ArgumentCaptor<NewUser> saved = ArgumentCaptor.forClass(NewUser.class);
        verify(mapper).insert(saved.capture());
        assertThat(saved.getValue().passwordHash()).startsWith("$2").doesNotContain("password1");
        assertThat(encoder.matches("password1", saved.getValue().passwordHash())).isTrue();
        assertThat(saved.getValue().email()).isEqualTo("taro@example.com");
        assertThat(response.user().handle()).isEqualTo("taro");
        assertThat(response.expiresAt()).isEqualTo(NOW.plus(Duration.ofMinutes(15)));
        assertThat(session.refreshToken()).isEqualTo(REFRESH);
        verify(refreshTokens).issue(7L);

        Jwt jwt = decoder.decode(response.accessToken());
        assertThat(jwt.getSubject()).isEqualTo("7");
        assertThat(jwt.getExpiresAt()).isEqualTo(NOW.plus(Duration.ofMinutes(15)));
    }

    @Test
    @DisplayName("メールアドレスとユーザーIDが両方使われていたら、409 で両方の理由を返す")
    void signupRejectsTakenEmailAndHandle() {
        when(mapper.existsByEmail("taro@example.com")).thenReturn(true);
        when(mapper.existsByHandle("taro")).thenReturn(true);

        assertThatThrownBy(() ->
                        service.signup(
                                new SignupRequest("taro@example.com", "password1", "taro", "太郎")))
                .isInstanceOfSatisfying(
                        ApiException.class,
                        ex -> {
                            assertThat(ex.status()).isEqualTo(HttpStatus.CONFLICT);
                            assertThat(ex.error().fields())
                                    .containsEntry("email", "このメールアドレスはすでに使われています")
                                    .containsEntry("handle", "このユーザーIDはすでに使われています");
                        });
        verify(mapper, never()).insert(any());
    }

    @Test
    @DisplayName("同時の登録で DB の重複不可に当たったら、どちらの項目かを見分けて 409 にする")
    void signupMapsDuplicateKeyToConflict() {
        when(mapper.insert(any()))
                .thenThrow(new DuplicateKeyException("violates \"uq_users_handle\""));

        assertThatThrownBy(() ->
                        service.signup(
                                new SignupRequest("taro@example.com", "password1", "taro", "太郎")))
                .isInstanceOfSatisfying(
                        ApiException.class,
                        ex -> assertThat(ex.error().fields()).containsOnlyKeys("handle"));

        doThrow(new DuplicateKeyException("uq_users_email")).when(mapper).insert(any());
        assertThatThrownBy(() ->
                        service.signup(
                                new SignupRequest("taro@example.com", "password1", "taro", "太郎")))
                .isInstanceOfSatisfying(
                        ApiException.class,
                        ex -> assertThat(ex.error().fields()).containsOnlyKeys("email"));
    }

    /** 試す1回を数えられた（止めていない）ことにする。 */
    private void allowAttempt() {
        when(mapper.reserveLoginAttempt(7L, NOW, NOW.plus(Duration.ofMinutes(15)), 5))
                .thenReturn(1);
    }

    @Test
    @DisplayName("正しいメールアドレスとパスワードなら JWT を返し、先に数えた回数を0に戻す")
    void loginSucceeds() {
        when(mapper.findByEmail("taro@example.com"))
                .thenReturn(Optional.of(user("password1", 0, null)));
        allowAttempt();

        AuthSession session = service.login(new LoginRequest(" Taro@Example.com ", "password1"));

        assertThat(decoder.decode(session.response().accessToken()).getSubject()).isEqualTo("7");
        assertThat(session.refreshToken()).isEqualTo(REFRESH);
        verify(mapper).resetLoginFailures(7L, NOW);
    }

    @Test
    @DisplayName("パスワードを比べる前に、5回目で15分止める時刻を渡して1回数える")
    void attemptIsReservedBeforeComparing() {
        when(mapper.findByEmail("taro@example.com"))
                .thenReturn(Optional.of(user("password1", 0, null)));
        allowAttempt();

        assertUnauthorized(new LoginRequest("taro@example.com", "password2"));

        verify(mapper).reserveLoginAttempt(7L, NOW, NOW.plus(Duration.ofMinutes(15)), 5);
        // 違っていたら、0に戻さない（数えた1回が残る）。リフレッシュトークンも出さない
        verify(mapper, never()).resetLoginFailures(anyLong(), any());
        verify(refreshTokens, never()).issue(anyLong());
    }

    @Test
    @DisplayName("登録されていないメールアドレスでも、同じ 401 の文を返す")
    void unknownEmailIsUnauthorized() {
        when(mapper.findByEmail("nobody@example.com")).thenReturn(Optional.empty());

        assertUnauthorized(new LoginRequest("nobody@example.com", "password1"));

        verify(mapper, never()).reserveLoginAttempt(anyLong(), any(), any(), anyInt());
    }

    @Test
    @DisplayName("止まっていて数えられないときは、正しいパスワードでも比べずに 429 を返す")
    void lockedAccountIsTooManyRequests() {
        when(mapper.findByEmail("taro@example.com"))
                .thenReturn(Optional.of(user("password1", 5, NOW.plusSeconds(60))));
        when(mapper.reserveLoginAttempt(anyLong(), any(), any(), anyInt())).thenReturn(0);

        assertThatThrownBy(() -> service.login(new LoginRequest("taro@example.com", "password1")))
                .isInstanceOfSatisfying(
                        ApiException.class,
                        ex -> {
                            assertThat(ex.status()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
                            assertThat(ex.error().message())
                                    .isEqualTo("ログインの失敗が続いたため、15分ほど待ってからもう一度お試しください");
                        });
        verify(mapper, never()).resetLoginFailures(anyLong(), any());
    }

    @Test
    @DisplayName("BCrypt が扱えない長いパスワードは、比べずに失敗として扱う")
    void tooLongPasswordIsUnauthorized() {
        when(mapper.findByEmail("taro@example.com"))
                .thenReturn(Optional.of(user("password1", 0, null)));
        allowAttempt();

        assertUnauthorized(new LoginRequest("taro@example.com", "あ".repeat(30)));

        verify(mapper, never()).resetLoginFailures(anyLong(), any());
    }

    @Test
    @DisplayName("JWT の本人を読める。いなくなっていたら 401")
    void meReturnsUserOrUnauthorized() {
        when(mapper.findById(7L)).thenReturn(Optional.of(user("password1", 0, null)));
        when(mapper.findById(8L)).thenReturn(Optional.empty());

        assertThat(service.me(7L).displayName()).isEqualTo("太郎");
        assertThatThrownBy(() -> service.me(8L))
                .isInstanceOfSatisfying(
                        ApiException.class,
                        ex -> assertThat(ex.status()).isEqualTo(HttpStatus.UNAUTHORIZED));
    }

    @Test
    @DisplayName("出し直すと、替えた券と、その人の新しい JWT を返す")
    void refreshIssuesNewAccessToken() {
        IssuedRefreshToken next = new IssuedRefreshToken("refresh-2", NOW.plus(Duration.ofDays(7)));
        when(refreshTokens.rotate("refresh-1"))
                .thenReturn(new RefreshTokenService.Rotation(7L, next));
        when(mapper.findById(7L)).thenReturn(Optional.of(user("password1", 0, null)));

        AuthSession session = service.refresh("refresh-1");

        assertThat(session.refreshToken()).isEqualTo(next);
        assertThat(session.response().user().handle()).isEqualTo("taro");
        assertThat(decoder.decode(session.response().accessToken()).getSubject()).isEqualTo("7");
    }

    @Test
    @DisplayName("券の人がもういなければ、券が使えないときと同じ 401 にする")
    void refreshOfMissingUserIsRejected() {
        when(refreshTokens.rotate("refresh-1"))
                .thenReturn(new RefreshTokenService.Rotation(8L, REFRESH));
        when(mapper.findById(8L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.refresh("refresh-1"))
                .isInstanceOf(RefreshRejectedException.class);
    }

    @Test
    @DisplayName("ログアウトは、券を止めるだけ")
    void logoutRevokesRefreshToken() {
        service.logout("refresh-1");

        verify(refreshTokens).revoke("refresh-1");
    }

    private void assertUnauthorized(LoginRequest request) {
        assertThatThrownBy(() -> service.login(request))
                .isInstanceOfSatisfying(
                        ApiException.class,
                        ex -> {
                            assertThat(ex.status()).isEqualTo(HttpStatus.UNAUTHORIZED);
                            assertThat(ex.error().message()).isEqualTo("メールアドレスかパスワードが違います");
                        });
    }
}
